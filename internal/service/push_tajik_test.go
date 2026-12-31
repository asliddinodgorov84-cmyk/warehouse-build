package service

import (
	"context"
	"strings"
	"testing"
	"time"

	"go.uber.org/zap"
	"warehouse/config"
	"warehouse/internal/models"
)

func TestTajikPush(t *testing.T) {
	cases := map[string]string{
		"Остаток ниже минимума":                                       "Боқимонда аз ҳадди ақал кам аст",
		"Цемент М400: осталось 40 мешк. (2.000 т), минимум 100 мешк.": "Сементи М400: 40 халта (2 тонна) мондааст, ҳадди ақал 100 халта.",
		"Отчёт за день":                                               "Ҳисоботи рӯз",
		"Отчёт за 29.12.2026.":                                        "Ҳисобот барои 29 декабр 2026.",
		"Сегодня продаж не было.":                                     "Имрӯз фурӯш набуд.",
		"Продано 30 мешк. на 1 500 000 сум (2 продаж).":               "30 халта ба 1 500 000 сум фурӯхта шуд (2 фурӯш).",
		"В кассе 500 000 сум.":                                        "Дар хазина 500 000 сум.",
		"В долг сегодня 1 000 сум.":                                   "Имрӯз ба насия 1 000 сум фурӯхта шуд.",
		"Открытых должников нет.":                                     "Қарздорони кушода нестанд.",
		"Кто остался должен:":                                         "Қарздорон:",
		"— Рустам: 1 000 сум":                                         "— Рустам: 1 000 сум",
		"… и ещё 3.":                                                  "… ва боз 3.",
		"Покупатель: $1 Рустам":                                       "Харидор: $1 Рустам",
		"Прошло: 26h5m0s":                                             "Гузашт: 26 соат 5 дақиқа.",
		"Прошло: 5m0s":                                                "Гузашт: 5 дақиқа.",
		"Прошло: 0s":                                                  "Гузашт: 0 сония.",
		"Неизвестная строка":                                          "Неизвестная строка",
	}
	for in, want := range cases {
		if got := TajikPush(in); got != want {
			t.Errorf("TajikPush(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestPushLanguageChoice(t *testing.T) {
	for _, lang := range []string{"ru", "tg"} {
		sent := map[string]string{}
		s := NewPushService(&config.PushConfig{Provider: "record"}, zap.NewNop())
		s.SetRecorder(func(_ context.Context, _, title, body string, data map[string]string) error {
			sent[data["audience"]] = title + "\n" + body
			return nil
		})
		s.SetLanguageSource(func(context.Context) string { return lang })
		debt := &models.DebtOverdue{ID: 1, BuyerName: "Рустам", BuyerPhone: "+1", AmountTon: 2, AmountMoney: 100, DueAt: time.Now().Add(-2 * time.Hour)}
		if err := s.NotifyDebtDue(context.Background(), debt, []string{"+2"}); err != nil {
			t.Fatal(err)
		}
		title, _ := s.localized(context.Background(), "Отчёт за день", "")
		if !strings.HasPrefix(sent["buyer"], "Срок возврата долга наступил") {
			t.Errorf("buyer text changed: %q", sent["buyer"])
		}
		wantOp, wantTitle := "Оператору: срок долга наступил", "Отчёт за день"
		if lang == "tg" {
			wantOp, wantTitle = "Ба оператор: мӯҳлати насия расид\nХаридор: Рустам\nТелефон: +1\nМиқдор: 2 тонна (100.00)\nМӯҳлат:", "Ҳисоботи рӯз"
		}
		if !strings.HasPrefix(sent["operator"], wantOp) || title != wantTitle {
			t.Errorf("%s: got %q / %q", lang, sent["operator"], title)
		}
	}
}
