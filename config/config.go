package config

import (
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"
)

type Config struct {
	Server        ServerConfig
	Database      DatabaseConfig
	Push          PushConfig
	Worker        WorkerConfig
	Gemini        GeminiConfig
	LoginPassword string
	BossPassword  string
	AdminPassword string
}

// GeminiConfig is read only on the server. The API key never goes to the browser.
type GeminiConfig struct {
	APIKey string
	Model  string
}

type ServerConfig struct {
	Host string
	Port string
}

type DatabaseConfig struct {
	Host     string
	Port     int
	User     string
	Password string
	Name     string
	SSLMode  string
	PoolSize int
}

type PushConfig struct {
	Provider         string // "firebase", "onesignal", "telegram", "mock"
	APIKey           string
	AppID            string
	TelegramBotToken string
	TelegramChatID   string
	OperatorPhone    string
}

type WorkerConfig struct {
	DebtCheckInterval time.Duration
	BatchSize         int
	// DailyReportTime is HH:MM in DailyReportTZ (Asia/Dushanbe by default).
	// The live value can also be changed in app settings.
	DailyReportTime string
	DailyReportTZ   string
}

func Load() *Config {
	// Render and most PaaS inject PORT. Prefer it over SERVER_PORT.
	port := getEnv("PORT", "")
	if port == "" {
		port = getEnv("SERVER_PORT", "8080")
	}

	db := DatabaseConfig{
		Host:     getEnv("DB_HOST", "localhost"),
		Port:     getEnvInt("DB_PORT", 5432),
		User:     getEnv("DB_USER", "postgres"),
		Password: getEnv("DB_PASSWORD", "postgres"),
		Name:     getEnv("DB_NAME", "warehouse"),
		SSLMode:  getEnv("DB_SSLMODE", "disable"),
		PoolSize: getEnvInt("DB_POOL_SIZE", 20),
	}
	if raw := os.Getenv("DATABASE_URL"); raw != "" {
		if parsed, err := parseDatabaseURL(raw); err == nil {
			db = *parsed
			db.PoolSize = getEnvInt("DB_POOL_SIZE", 20)
		}
	}

	// Passwords come only from the environment; there is no default.
	// BOSS_PASSWORD and ADMIN_PASSWORD split the two logins. LOGIN_PASSWORD
	// remains the fallback so a live deploy that still has only that variable
	// keeps signing in until the separate passwords are set.
	loginPassword := os.Getenv("LOGIN_PASSWORD")
	bossPassword := os.Getenv("BOSS_PASSWORD")
	adminPassword := os.Getenv("ADMIN_PASSWORD")
	if bossPassword == "" {
		bossPassword = loginPassword
	}
	if adminPassword == "" {
		adminPassword = loginPassword
	}

	return &Config{
		Server: ServerConfig{
			Host: getEnv("SERVER_HOST", "0.0.0.0"),
			Port: port,
		},
		Database: db,
		Push: PushConfig{
			Provider:         getEnv("PUSH_PROVIDER", "record"),
			APIKey:           getEnv("PUSH_API_KEY", ""),
			AppID:            getEnv("PUSH_APP_ID", ""),
			TelegramBotToken: getEnv("TELEGRAM_BOT_TOKEN", ""),
			TelegramChatID:   getEnv("TELEGRAM_CHAT_ID", ""),
			OperatorPhone:    getEnv("OPERATOR_PHONE", ""),
		},
		Worker: WorkerConfig{
			DebtCheckInterval: getEnvDuration("DEBT_CHECK_INTERVAL", 1*time.Minute),
			BatchSize:         getEnvInt("WORKER_BATCH_SIZE", 100),
			DailyReportTime:   getEnv("DAILY_REPORT_TIME", "20:00"),
			DailyReportTZ:     getEnv("DAILY_REPORT_TZ", "Asia/Dushanbe"),
		},
		Gemini: GeminiConfig{
			APIKey: strings.TrimSpace(os.Getenv("GEMINI_API_KEY")),
			Model:  getEnv("GEMINI_MODEL", "gemini-3.5-flash-lite"),
		},
		LoginPassword: loginPassword,
		BossPassword:  bossPassword,
		AdminPassword: adminPassword,
	}
}

func parseDatabaseURL(raw string) (*DatabaseConfig, error) {
	u, err := url.Parse(raw)
	if err != nil {
		return nil, err
	}
	password, _ := u.User.Password()
	host := u.Hostname()
	port := 5432
	if u.Port() != "" {
		if p, err := strconv.Atoi(u.Port()); err == nil {
			port = p
		}
	}
	name := strings.TrimPrefix(u.Path, "/")
	ssl := u.Query().Get("sslmode")
	if ssl == "" {
		ssl = "require"
	}
	return &DatabaseConfig{
		Host:     host,
		Port:     port,
		User:     u.User.Username(),
		Password: password,
		Name:     name,
		SSLMode:  ssl,
	}, nil
}

func (c *DatabaseConfig) DSN() string {
	return "postgres://" + c.User + ":" + c.Password + "@" + c.Host + ":" +
		strconv.Itoa(c.Port) + "/" + c.Name + "?sslmode=" + c.SSLMode +
		"&pool_max_conns=" + strconv.Itoa(c.PoolSize)
}

func getEnv(key, defaultVal string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return defaultVal
}

func getEnvInt(key string, defaultVal int) int {
	if v := os.Getenv(key); v != "" {
		if i, err := strconv.Atoi(v); err == nil {
			return i
		}
	}
	return defaultVal
}

func getEnvDuration(key string, defaultVal time.Duration) time.Duration {
	if v := os.Getenv(key); v != "" {
		if d, err := time.ParseDuration(v); err == nil {
			return d
		}
	}
	return defaultVal
}
