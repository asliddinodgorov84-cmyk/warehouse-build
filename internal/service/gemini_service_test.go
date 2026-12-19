package service

import (
	"context"
	"errors"
	"testing"

	"go.uber.org/zap"
	"warehouse/config"
)

func TestGeminiMissingKeyDoesNotPanic(t *testing.T) {
	svc := NewGeminiService(&config.GeminiConfig{}, zap.NewNop())
	if svc.Ready() {
		t.Fatal("empty key must not be ready")
	}
	_, err := svc.Generate(context.Background(), "привет")
	if !errors.Is(err, ErrGeminiNoKey) {
		t.Fatalf("want missing key, got %v", err)
	}
}

func TestGeminiDefaultModel(t *testing.T) {
	svc := NewGeminiService(&config.GeminiConfig{APIKey: "x"}, zap.NewNop())
	if svc.Model() != "gemini-3.5-flash-lite" {
		t.Fatalf("model %s", svc.Model())
	}
}
