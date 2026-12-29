package service

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"warehouse/config"
	"warehouse/internal/models"
	"go.uber.org/zap"
)

type PushService struct {
	cfg    *config.PushConfig
	logger *zap.Logger
	client *http.Client
	record func(ctx context.Context, phone, title, body string, data map[string]string) error
	lang   func(ctx context.Context) string
}

func NewPushService(cfg *config.PushConfig, logger *zap.Logger) *PushService {
	return &PushService{
		cfg:    cfg,
		logger: logger,
		client: &http.Client{Timeout: 10 * time.Second},
	}
}

func (s *PushService) SetRecorder(record func(ctx context.Context, phone, title, body string, data map[string]string) error) {
	s.record = record
}

func (s *PushService) SendDebtReminder(ctx context.Context, debt *models.DebtOverdue) error {
	title := "⚠️ Просрочен возврат долга"
	body := fmt.Sprintf("Покупатель: %s\nСумма: %.3f тн (%.2f руб.)\nСрок был: %s\nПросрочено: %d дн.",
		debt.BuyerName, debt.AmountTon, debt.AmountMoney,
		debt.DueAt.Format("02.01.2006 15:04"), debt.DaysOverdue)

	data := map[string]string{
		"type":        "debt_overdue",
		"debt_id":     fmt.Sprintf("%d", debt.ID),
		"buyer_name":  debt.BuyerName,
		"amount_ton":  fmt.Sprintf("%.3f", debt.AmountTon),
		"due_at":      debt.DueAt.Format(time.RFC3339),
	}

	return s.send(ctx, debt.BuyerPhone, title, body, data)
}

func (s *PushService) SendDebtDueSoon(ctx context.Context, debt *models.DebtOverdue) error {
	title := "📅 Скоро срок возврата долга"
	body := fmt.Sprintf("Покупатель: %s\nСумма: %.3f тн (%.2f руб.)\nСрок: %s",
		debt.BuyerName, debt.AmountTon, debt.AmountMoney,
		debt.DueAt.Format("02.01.2006 15:04"))

	data := map[string]string{
		"type":        "debt_due_soon",
		"debt_id":     fmt.Sprintf("%d", debt.ID),
		"buyer_name":  debt.BuyerName,
		"amount_ton":  fmt.Sprintf("%.3f", debt.AmountTon),
		"due_at":      debt.DueAt.Format(time.RFC3339),
	}

	return s.send(ctx, debt.BuyerPhone, title, body, data)
}

func (s *PushService) SendCustom(ctx context.Context, phone, title, body string, data map[string]string) error {
	return s.send(ctx, phone, title, body, data)
}

// NotifyDebtDue sends two separate reminders when the due time arrives:
// one to the buyer's phone, and one to each operator phone.
func (s *PushService) NotifyDebtDue(ctx context.Context, debt *models.DebtOverdue, operatorPhones []string) error {
	late := time.Since(debt.DueAt).Round(time.Minute)
	if late < 0 {
		late = 0
	}
	when := debt.DueAt.Format("02.01.2006 15:04")
	buyerData := map[string]string{
		"type":       "debt_due",
		"audience":   "buyer",
		"debt_id":    fmt.Sprintf("%d", debt.ID),
		"buyer_name": debt.BuyerName,
		"amount_ton": fmt.Sprintf("%.3f", debt.AmountTon),
		"due_at":     debt.DueAt.Format(time.RFC3339),
	}
	operatorData := map[string]string{
		"type":       "debt_due",
		"audience":   "operator",
		"debt_id":    fmt.Sprintf("%d", debt.ID),
		"buyer_name": debt.BuyerName,
		"amount_ton": fmt.Sprintf("%.3f", debt.AmountTon),
		"due_at":     debt.DueAt.Format(time.RFC3339),
	}

	var problems []error
	buyerPhone := strings.TrimSpace(debt.BuyerPhone)
	if buyerPhone == "" {
		problems = append(problems, fmt.Errorf("у покупателя %s нет телефона", debt.BuyerName))
	} else if err := s.send(ctx, buyerPhone, "Срок возврата долга наступил",
		fmt.Sprintf("Нужно вернуть %.3f т (%.2f). Срок: %s. Прошло: %s", debt.AmountTon, debt.AmountMoney, when, late),
		buyerData); err != nil {
		problems = append(problems, fmt.Errorf("покупатель: %w", err))
	}

	targets := uniquePhones(append(operatorPhones, s.cfg.OperatorPhone))
	if len(targets) == 0 {
		problems = append(problems, fmt.Errorf("нет телефона оператора"))
	}
	title, body := "Оператору: срок долга наступил",
		fmt.Sprintf("Покупатель: %s\nТелефон: %s\nСумма: %.3f т (%.2f)\nСрок: %s\nПрошло: %s",
			debt.BuyerName, buyerPhone, debt.AmountTon, debt.AmountMoney, when, late)
	if len(targets) > 0 {
		title, body = s.localized(ctx, title, body)
	}
	for _, phone := range targets {
		if err := s.send(ctx, phone, title, body, operatorData); err != nil {
			problems = append(problems, fmt.Errorf("оператор %s: %w", phone, err))
		}
	}
	return errors.Join(problems...)
}

// NotifyOwner pushes a message to the owner's phones. With the record/mock
// providers it stays in the boss site's alert list, not among debt notices.
func (s *PushService) NotifyOwner(ctx context.Context, phones []string, title, body string, data map[string]string) error {
	title, body = s.localized(ctx, title, body)
	switch s.cfg.Provider {
	case "telegram":
		return s.sendTelegram(ctx, title, body, data)
	case "firebase", "onesignal":
		targets := uniquePhones(phones)
		if len(targets) == 0 {
			return fmt.Errorf("у владельца нет телефона")
		}
		var problems []error
		for _, phone := range targets {
			if err := s.send(ctx, phone, title, body, data); err != nil {
				problems = append(problems, fmt.Errorf("%s: %w", phone, err))
			}
		}
		return errors.Join(problems...)
	default:
		s.logger.Info("Owner notice kept in the app", zap.String("title", title), zap.String("body", body))
		return nil
	}
}

func uniquePhones(phones []string) []string {
	seen := map[string]bool{}
	var out []string
	for _, phone := range phones {
		phone = strings.TrimSpace(phone)
		if phone == "" || seen[phone] {
			continue
		}
		seen[phone] = true
		out = append(out, phone)
	}
	return out
}

func (s *PushService) send(ctx context.Context, phone, title, body string, data map[string]string) error {
	switch s.cfg.Provider {
	case "firebase":
		return s.sendFirebase(ctx, phone, title, body, data)
	case "onesignal":
		return s.sendOneSignal(ctx, phone, title, body, data)
	case "telegram":
		return s.sendTelegram(ctx, title, body, data)
	case "record":
		return s.sendRecord(ctx, phone, title, body, data)
	default:
		if err := s.sendRecord(ctx, phone, title, body, data); err != nil {
			return err
		}
		return s.sendMock(ctx, phone, title, body, data)
	}
}

func (s *PushService) sendRecord(ctx context.Context, phone, title, body string, data map[string]string) error {
	if s.record == nil {
		return errors.New("qarz xabari yozilmagan")
	}
	return s.record(ctx, phone, title, body, data)
}

func (s *PushService) sendMock(ctx context.Context, phone, title, body string, data map[string]string) error {
	s.logger.Info("PUSH NOTIFICATION (mock)",
		zap.String("phone", phone),
		zap.String("title", title),
		zap.String("body", body),
		zap.Any("data", data),
	)
	return nil
}

func (s *PushService) sendFirebase(ctx context.Context, phone, title, body string, data map[string]string) error {
	// Firebase Cloud Messaging - requires device token, not phone
	// This is a simplified version; real implementation needs token management
	url := "https://fcm.googleapis.com/fcm/send"
	payload := map[string]interface{}{
		"to": phone, // In reality, this should be a device token
		"notification": map[string]string{
			"title": title,
			"body":  body,
		},
		"data": data,
	}
	return s.postJSON(ctx, url, payload, map[string]string{
		"Authorization": "key=" + s.cfg.APIKey,
		"Content-Type":  "application/json",
	})
}

func (s *PushService) sendOneSignal(ctx context.Context, phone, title, body string, data map[string]string) error {
	url := "https://onesignal.com/api/v1/notifications"
	payload := map[string]interface{}{
		"app_id":           s.cfg.AppID,
		"include_phone_numbers": []string{phone},
		"headings":         map[string]string{"en": title},
		"contents":         map[string]string{"en": body},
		"data":             data,
	}
	return s.postJSON(ctx, url, payload, map[string]string{
		"Authorization": "Basic " + s.cfg.APIKey,
		"Content-Type":  "application/json",
	})
}

func (s *PushService) sendTelegram(ctx context.Context, title, body string, data map[string]string) error {
	if s.cfg.TelegramBotToken == "" || s.cfg.TelegramChatID == "" {
		return s.sendMock(ctx, "", title, body, data)
	}

	text := fmt.Sprintf("*%s*\n\n%s", title, body)
	url := fmt.Sprintf("https://api.telegram.org/bot%s/sendMessage", s.cfg.TelegramBotToken)
	payload := map[string]interface{}{
		"chat_id":    s.cfg.TelegramChatID,
		"text":       text,
		"parse_mode": "Markdown",
	}
	return s.postJSON(ctx, url, payload, map[string]string{"Content-Type": "application/json"})
}

func (s *PushService) postJSON(ctx context.Context, url string, payload interface{}, headers map[string]string) error {
	body, err := json.Marshal(payload)
	if err != nil {
		return err
	}

	req, err := http.NewRequestWithContext(ctx, "POST", url, bytes.NewBuffer(body))
	if err != nil {
		return err
	}
	for k, v := range headers {
		req.Header.Set(k, v)
	}

	resp, err := s.client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 400 {
		return fmt.Errorf("push provider returned status %d", resp.StatusCode)
	}
	return nil
}