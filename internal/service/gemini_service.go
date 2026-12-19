package service

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"go.uber.org/zap"
	"warehouse/config"
)

var ErrGeminiNoKey = errors.New("gemini key missing")

// GeminiService talks to Gemini from the server. The key stays in this process.
type GeminiService struct {
	cfg    config.GeminiConfig
	logger *zap.Logger
	client *http.Client
	base   string
}

func NewGeminiService(cfg *config.GeminiConfig, logger *zap.Logger) *GeminiService {
	model := strings.TrimSpace(cfg.Model)
	if model == "" || !safeModelName(model) {
		model = "gemini-3.5-flash-lite"
	}
	return &GeminiService{
		cfg:    config.GeminiConfig{APIKey: strings.TrimSpace(cfg.APIKey), Model: model},
		logger: logger,
		client: &http.Client{Timeout: 25 * time.Second},
		base:   "https://generativelanguage.googleapis.com/v1beta",
	}
}

func safeModelName(name string) bool {
	for _, ch := range name {
		ok := (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || (ch >= '0' && ch <= '9') || ch == '.' || ch == '-' || ch == '_'
		if !ok {
			return false
		}
	}
	return true
}

func (s *GeminiService) Ready() bool {
	return s != nil && s.cfg.APIKey != ""
}

func (s *GeminiService) Model() string {
	if s == nil {
		return ""
	}
	return s.cfg.Model
}

// Ping sends a tiny text request so the owner can see Gemini answers.
func (s *GeminiService) Ping(ctx context.Context) (string, error) {
	return s.Generate(ctx, "Ответь одним словом: ок")
}

type geminiPart struct {
	Text string `json:"text,omitempty"`
}

type geminiContent struct {
	Role  string       `json:"role,omitempty"`
	Parts []geminiPart `json:"parts"`
}

type geminiRequest struct {
	Contents []geminiContent `json:"contents"`
}

type geminiResponse struct {
	Candidates []struct {
		Content struct {
			Parts []struct {
				Text string `json:"text"`
			} `json:"parts"`
		} `json:"content"`
	} `json:"candidates"`
	Error *struct {
		Message string `json:"message"`
		Status  string `json:"status"`
	} `json:"error"`
}

// Generate sends text to the configured model. Audio can be added in a later step.
func (s *GeminiService) Generate(ctx context.Context, text string) (string, error) {
	if s == nil || s.cfg.APIKey == "" {
		return "", ErrGeminiNoKey
	}
	text = strings.TrimSpace(text)
	if text == "" {
		return "", errors.New("empty prompt")
	}
	body, err := json.Marshal(geminiRequest{
		Contents: []geminiContent{{Role: "user", Parts: []geminiPart{{Text: text}}}},
	})
	if err != nil {
		return "", err
	}
	url := fmt.Sprintf("%s/models/%s:generateContent", s.base, s.cfg.Model)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(body))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("x-goog-api-key", s.cfg.APIKey)

	resp, err := s.client.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return "", err
	}
	var parsed geminiResponse
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return "", fmt.Errorf("gemini reply unreadable")
	}
	if parsed.Error != nil && parsed.Error.Message != "" {
		return "", fmt.Errorf("gemini: %s", parsed.Error.Message)
	}
	if resp.StatusCode >= 400 {
		return "", fmt.Errorf("gemini status %d", resp.StatusCode)
	}
	var out []string
	for _, cand := range parsed.Candidates {
		for _, part := range cand.Content.Parts {
			if strings.TrimSpace(part.Text) != "" {
				out = append(out, strings.TrimSpace(part.Text))
			}
		}
	}
	if len(out) == 0 {
		return "", errors.New("gemini empty reply")
	}
	return strings.Join(out, "\n"), nil
}
