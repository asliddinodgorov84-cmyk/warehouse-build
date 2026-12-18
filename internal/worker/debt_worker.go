package worker

import (
	"context"
	"fmt"
	"strconv"
	"strings"
	"sync"
	"time"

	"go.uber.org/zap"
	"warehouse/config"
	"warehouse/internal/models"
	"warehouse/internal/repository"
	"warehouse/internal/service"
)

type DebtWorker struct {
	debtRepo    *repository.DebtRepo
	ledger      *repository.LedgerRepo
	deviceRepo  *repository.DeviceRepo
	pushService *service.PushService
	logger      *zap.Logger
	cfg         *config.WorkerConfig
	mu          sync.Mutex
	running     bool
	stopCh      chan struct{}
	wg          sync.WaitGroup
}

func NewDebtWorker(
	debtRepo *repository.DebtRepo,
	deviceRepo *repository.DeviceRepo,
	pushService *service.PushService,
	logger *zap.Logger,
	cfg *config.WorkerConfig,
) *DebtWorker {
	return &DebtWorker{
		debtRepo:    debtRepo,
		deviceRepo:  deviceRepo,
		pushService: pushService,
		logger:      logger,
		cfg:         cfg,
		stopCh:      make(chan struct{}),
	}
}

// WatchStock makes each tick also tell the owner about stock under the minimum.
func (w *DebtWorker) WatchStock(ledger *repository.LedgerRepo) {
	w.ledger = ledger
}

func (w *DebtWorker) Start(ctx context.Context) {
	w.mu.Lock()
	if w.running {
		w.mu.Unlock()
		return
	}
	w.running = true
	w.mu.Unlock()

	w.logger.Info("Starting debt reminder worker",
		zap.Duration("interval", w.cfg.DebtCheckInterval),
		zap.Int("batch_size", w.cfg.BatchSize),
	)

	w.wg.Add(1)
	go w.run(ctx)
}

func (w *DebtWorker) Stop() {
	w.mu.Lock()
	if !w.running {
		w.mu.Unlock()
		return
	}
	w.running = false
	close(w.stopCh)
	w.mu.Unlock()

	w.wg.Wait()
	w.logger.Info("Debt reminder worker stopped")
}

func (w *DebtWorker) run(ctx context.Context) {
	defer w.wg.Done()

	ticker := time.NewTicker(w.cfg.DebtCheckInterval)
	defer ticker.Stop()

	w.checkAndNotify(ctx)

	for {
		select {
		case <-ctx.Done():
			return
		case <-w.stopCh:
			return
		case <-ticker.C:
			w.checkAndNotify(ctx)
		}
	}
}

func (w *DebtWorker) notifyLowStock(ctx context.Context) {
	if w.ledger == nil {
		return
	}
	alerts, err := w.ledger.ClaimAlerts(ctx)
	if err != nil {
		w.logger.Error("Failed to claim low-stock alerts", zap.Error(err))
		return
	}
	if len(alerts) == 0 {
		return
	}
	phones, err := w.deviceRepo.ListPhonesByRole(ctx, "manager")
	if err != nil {
		w.logger.Error("Failed to load owner phones", zap.Error(err))
	}
	for _, alert := range alerts {
		factor, _ := alert["conversion_factor"].(float64)
		stock, _ := alert["stock_ton"].(float64)
		minimum, _ := alert["min_ton"].(float64)
		name, _ := alert["product_name"].(string)
		body := fmt.Sprintf("%s: осталось %.0f мешк. (%.3f т), минимум %.0f мешк.", name, stock*factor, stock, minimum*factor)
		data := map[string]string{"type": "low_stock", "alert_id": fmt.Sprint(alert["id"]), "product_name": name}
		if err := w.pushService.NotifyOwner(ctx, phones, "Остаток ниже минимума", body, data); err != nil {
			w.logger.Error("Failed to notify owner about low stock", zap.String("product", name), zap.Error(err))
		}
	}
}

func (w *DebtWorker) checkAndNotify(ctx context.Context) {
	w.notifyLowStock(ctx)
	w.maybeSendDailyReport(ctx)
	due, err := w.debtRepo.ClaimDue(ctx, w.cfg.BatchSize)
	if err != nil {
		w.logger.Error("Failed to claim debts whose return time has arrived", zap.Error(err))
		return
	}
	if len(due) == 0 {
		w.logger.Debug("No debts reached their return time")
		return
	}

	phones, err := w.deviceRepo.ListPhonesByRole(ctx, "admin")
	if err != nil {
		w.logger.Error("Failed to load operator phones", zap.Error(err))
		phones = nil
	}

	w.logger.Info("Debts reached their return time",
		zap.Int("count", len(due)),
		zap.Int("operators", len(phones)),
	)
	for _, debt := range due {
		w.notifyDebt(ctx, debt, phones)
	}
}

func parseHHMM(value string) (hour, minute int, ok bool) {
	parts := strings.Split(strings.TrimSpace(value), ":")
	if len(parts) != 2 {
		return 0, 0, false
	}
	h, errH := strconv.Atoi(parts[0])
	m, errM := strconv.Atoi(parts[1])
	if errH != nil || errM != nil || h < 0 || h > 23 || m < 0 || m > 59 {
		return 0, 0, false
	}
	return h, m, true
}

func moneyText(value float64) string {
	n := int64(value + 0.5)
	if n < 0 {
		n = -n
	}
	s := strconv.FormatInt(n, 10)
	var parts []string
	for len(s) > 3 {
		parts = append([]string{s[len(s)-3:]}, parts...)
		s = s[:len(s)-3]
	}
	parts = append([]string{s}, parts...)
	out := strings.Join(parts, " ")
	if value < 0 {
		return "-" + out
	}
	return out
}

func (w *DebtWorker) maybeSendDailyReport(ctx context.Context) {
	if w.ledger == nil {
		return
	}
	tzName := w.cfg.DailyReportTZ
	if strings.TrimSpace(tzName) == "" {
		tzName = "Asia/Dushanbe"
	}
	loc, err := time.LoadLocation(tzName)
	if err != nil {
		w.logger.Error("Daily report timezone", zap.String("tz", tzName), zap.Error(err))
		loc = time.FixedZone("UTC+5", 5*3600)
	}
	now := time.Now().In(loc)
	fallback := w.cfg.DailyReportTime
	if fallback == "" {
		fallback = "20:00"
	}
	when, err := w.ledger.GetSetting(ctx, "daily_report_time", fallback)
	if err != nil {
		w.logger.Error("Daily report time setting", zap.Error(err))
		when = fallback
	}
	hour, minute, ok := parseHHMM(when)
	if !ok {
		hour, minute, _ = parseHHMM("20:00")
	}
	if now.Hour() < hour || (now.Hour() == hour && now.Minute() < minute) {
		return
	}

	day := now.Format("2006-01-02")
	title := "Отчёт за день"
	body, err := w.buildDailyReport(ctx, day, loc)
	if err != nil {
		w.logger.Error("Failed to build daily report", zap.Error(err))
		return
	}
	claimed, err := w.ledger.ClaimDailyReport(ctx, day, body)
	if err != nil {
		w.logger.Error("Failed to claim daily report", zap.Error(err))
		return
	}
	if !claimed {
		return
	}

	data := map[string]string{
		"type": "daily_report",
		"date": day,
		"path": "#/reports?day=" + day,
	}
	phones, err := w.deviceRepo.ListPhonesByRole(ctx, "manager")
	if err != nil {
		w.logger.Error("Failed to load owner phones for daily report", zap.Error(err))
	}
	if err := w.pushService.NotifyOwner(ctx, phones, title, body, data); err != nil {
		w.logger.Error("Failed to push daily report", zap.Error(err))
		_ = w.ledger.ClearDailyReport(ctx, day)
		return
	}
	if _, err := w.ledger.SaveOwnerNotice(ctx, "daily_report", title, body, data); err != nil {
		w.logger.Error("Failed to store daily report notice", zap.Error(err))
	}
	w.logger.Info("Daily report sent", zap.String("day", day), zap.String("time", when), zap.String("tz", tzName))
}

func (w *DebtWorker) buildDailyReport(ctx context.Context, day string, loc *time.Location) (string, error) {
	summary, err := w.ledger.Summary(ctx, day, day)
	if err != nil {
		return "", err
	}
	brands, _ := summary["brands"].([]repository.Row)
	var salesCount int
	var bags, revenue, paid, credit float64
	for _, row := range brands {
		count, _ := asFloat(row["sales_count"])
		salesCount += int(count)
		qty, _ := asFloat(row["qty_ton"])
		factor, _ := asFloat(row["conversion_factor"])
		if factor <= 0 {
			factor = 20
		}
		bags += qty * factor
		rev, _ := asFloat(row["revenue"])
		revenue += rev
		p, _ := asFloat(row["paid"])
		paid += p
		c, _ := asFloat(row["credit"])
		credit += c
	}

	dateLabel := day
	if parsed, err := time.ParseInLocation("2006-01-02", day, loc); err == nil {
		dateLabel = parsed.Format("02.01.2006")
	}

	var lines []string
	lines = append(lines, "Отчёт за "+dateLabel+".")
	if salesCount == 0 {
		lines = append(lines, "Сегодня продаж не было.")
	} else {
		lines = append(lines, fmt.Sprintf("Продано %.0f мешк. на %s сум (%d продаж).", bags, moneyText(revenue), salesCount))
		lines = append(lines, fmt.Sprintf("В кассе %s сум.", moneyText(paid)))
		if credit > 0 {
			lines = append(lines, fmt.Sprintf("В долг сегодня %s сум.", moneyText(credit)))
		}
	}

	debts, err := w.ledger.Debts(ctx)
	if err != nil {
		return "", err
	}
	type debtor struct {
		name string
		sum  float64
	}
	byBuyer := map[int64]*debtor{}
	order := []int64{}
	for _, row := range debts {
		id, _ := asInt64(row["buyer_id"])
		remain, _ := asFloat(row["remain_money"])
		if remain <= 0 {
			continue
		}
		name, _ := row["buyer_name"].(string)
		if item, ok := byBuyer[id]; ok {
			item.sum += remain
			continue
		}
		byBuyer[id] = &debtor{name: name, sum: remain}
		order = append(order, id)
	}
	if len(order) == 0 {
		lines = append(lines, "Открытых должников нет.")
	} else {
		lines = append(lines, "Кто остался должен:")
		limit := 6
		if len(order) < limit {
			limit = len(order)
		}
		for i := 0; i < limit; i++ {
			item := byBuyer[order[i]]
			lines = append(lines, fmt.Sprintf("— %s: %s сум", item.name, moneyText(item.sum)))
		}
		if len(order) > limit {
			lines = append(lines, fmt.Sprintf("… и ещё %d.", len(order)-limit))
		}
	}
	return strings.Join(lines, "\n"), nil
}

func asFloat(value any) (float64, bool) {
	switch v := value.(type) {
	case float64:
		return v, true
	case float32:
		return float64(v), true
	case int:
		return float64(v), true
	case int32:
		return float64(v), true
	case int64:
		return float64(v), true
	case string:
		n, err := strconv.ParseFloat(v, 64)
		return n, err == nil
	default:
		return 0, false
	}
}

func asInt64(value any) (int64, bool) {
	switch v := value.(type) {
	case int64:
		return v, true
	case int32:
		return int64(v), true
	case int:
		return int64(v), true
	case float64:
		return int64(v), true
	default:
		return 0, false
	}
}

func (w *DebtWorker) notifyDebt(ctx context.Context, debt *models.DebtOverdue, operatorPhones []string) {
	if err := w.pushService.NotifyDebtDue(ctx, debt, operatorPhones); err != nil {
		w.logger.Error("Failed to send debt notification",
			zap.Int64("debt_id", debt.ID),
			zap.Error(err),
		)
		if clearErr := w.debtRepo.ClearReminder(ctx, debt.ID); clearErr != nil {
			w.logger.Error("Failed to retry debt reminder later",
				zap.Int64("debt_id", debt.ID),
				zap.Error(clearErr),
			)
		}
		return
	}

	w.logger.Info("Debt notification sent",
		zap.Int64("debt_id", debt.ID),
		zap.String("buyer", debt.BuyerName),
		zap.String("buyer_phone", debt.BuyerPhone),
		zap.Strings("operator_phones", operatorPhones),
		zap.Time("due_at", debt.DueAt),
	)
}
