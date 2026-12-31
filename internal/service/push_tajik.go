package service

import (
	"context"
	"regexp"
	"strings"
)

// PushLangSetting is the app_settings key that holds the language of push texts for staff.
const PushLangSetting = "push_lang"

// SetLanguageSource tells PushService which language the boss chose. Without it texts stay Russian.
func (s *PushService) SetLanguageSource(source func(ctx context.Context) string) {
	s.lang = source
}

// localized returns title and body in the chosen language; unknown lines stay as they are.
func (s *PushService) localized(ctx context.Context, title, body string) (string, string) {
	if s.lang == nil || s.lang(ctx) != "tg" {
		return title, body
	}
	return TajikPush(title), TajikPush(body)
}

type pushRule struct {
	pattern *regexp.Regexp
	out     string
}

func rule(pattern, out string) pushRule {
	return pushRule{regexp.MustCompile("^" + pattern + "$"), out}
}

// Daily report lines match noticeRules in web-boss/src/tajik.ts.
var tajikPushRules = []pushRule{
	rule("Остаток ниже минимума", "Боқимонда аз ҳадди ақал кам аст"),
	rule("(.+): осталось (-?[0-9.]+) мешк\\. \\((-?[0-9.]+) т\\), минимум (-?[0-9.]+) мешк\\.", "${1}: ${2} халта (${3} тонна) мондааст, ҳадди ақал ${4} халта."),

	rule("Отчёт за день", "Ҳисоботи рӯз"),
	rule("Отчёт за (.+)\\.", "Ҳисобот барои ${1}."),
	rule("Сегодня продаж не было\\.", "Имрӯз фурӯш набуд."),
	rule("Продано (.+) мешк\\. на (.+) сум \\(([0-9]+) продаж\\)\\.", "${1} халта ба ${2} сум фурӯхта шуд (${3} фурӯш)."),
	rule("В кассе (.+) сум\\.", "Дар хазина ${1} сум."),
	rule("В долг сегодня (.+) сум\\.", "Имрӯз ба насия ${1} сум."),
	rule("Открытых должников нет\\.", "Қарздор нест."),
	rule("Кто остался должен:", "Қарздорон:"),
	rule("… и ещё ([0-9]+)\\.", "… ва боз ${1}."),

	rule("Оператору: срок долга наступил", "Ба оператор: мӯҳлати насия расид"),
	rule("Покупатель: (.*)", "Харидор: ${1}"),
	rule("Сумма: ([0-9.]+) т \\((.*)\\)", "Маблағ: ${1} т (${2})"),
	rule("Срок: (.*)", "Мӯҳлат: ${1}"),
	rule("Прошло: ([0-9]+)h([0-9]+)m[0-9.]+s", "Гузашт: ${1} соат ${2} дақиқа."),
	rule("Прошло: ([0-9]+)m[0-9.]+s", "Гузашт: ${1} дақиқа."),
	rule("Прошло: ([0-9.]+)s", "Гузашт: ${1} сония"),
}

// TajikPush translates a push text line by line.
func TajikPush(text string) string {
	lines := strings.Split(text, "\n")
	for i, line := range lines {
		for _, r := range tajikPushRules {
			if r.pattern.MatchString(line) {
				lines[i] = r.pattern.ReplaceAllString(line, r.out)
				break
			}
		}
	}
	return strings.Join(lines, "\n")
}
