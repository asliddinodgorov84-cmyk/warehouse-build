package handler

import (
	"errors"
	"net/http"
	"strings"

	"go.uber.org/zap"
	"warehouse/internal/service"
)

func (h *Handler) geminiStatus(w http.ResponseWriter, r *http.Request) {
	ready := h.gemini != nil && h.gemini.Ready()
	model := ""
	if h.gemini != nil {
		model = h.gemini.Model()
	}
	payload := map[string]any{
		"ready": ready,
		"model": model,
	}
	if !ready {
		payload["message_ru"] = "Ключ Gemini не задан. Помощник работает как раньше. Добавьте GEMINI_API_KEY на сервере."
		payload["message_uz"] = "Gemini калити йўқ. Ёрдамчи аввалгидек ишлайди. Серверга GEMINI_API_KEY қўшинг."
	}
	h.respondSuccess(w, http.StatusOK, "ok", payload)
}

func (h *Handler) geminiPing(w http.ResponseWriter, r *http.Request) {
	if h.gemini == nil || !h.gemini.Ready() {
		h.respondError(w, http.StatusServiceUnavailable,
			"Ключ Gemini не задан. Помощник работает как раньше. Добавьте GEMINI_API_KEY на сервере.",
			"GEMINI_NO_KEY", nil)
		return
	}
	var req struct {
		Text string `json:"text"`
	}
	if err := h.bindJSON(r, &req); err != nil {
		h.respondError(w, http.StatusBadRequest, "bad json", "BAD_REQUEST", nil)
		return
	}
	text := strings.TrimSpace(req.Text)
	if text == "" {
		text = "Ответь одним словом: ок"
	}
	if len([]rune(text)) > 500 {
		h.respondError(w, http.StatusBadRequest, "слишком длинный текст", "BAD_REQUEST", nil)
		return
	}
	reply, err := h.gemini.Generate(r.Context(), text)
	if errors.Is(err, service.ErrGeminiNoKey) {
		h.respondError(w, http.StatusServiceUnavailable,
			"Ключ Gemini не задан. Помощник работает как раньше.",
			"GEMINI_NO_KEY", nil)
		return
	}
	if err != nil {
		h.logger.Warn("Gemini ping failed", zap.Error(err))
		h.respondError(w, http.StatusBadGateway, "Gemini сейчас не ответил. Помощник работает как раньше.", "GEMINI_FAILED", nil)
		return
	}
	h.respondSuccess(w, http.StatusOK, "ok", map[string]string{"text": reply, "model": h.gemini.Model()})
}
