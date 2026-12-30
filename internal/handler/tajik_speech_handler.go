package handler

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"os/exec"
	"strings"
	"time"
	"unicode/utf8"

	"go.uber.org/zap"
)

const maxCachedSpeech = 1 << 20

var (
	// The Saidzoda plan allows one request at a time.
	tajikSlots  = make(chan struct{}, 1)
	tajikSpoken = &speechCache{items: map[string][]byte{}}
)

// tajikSpeech reads a Tajik answer aloud through Saidzoda AI. The key never leaves the server.
// Any failure is a plain 503: the browser then falls back to its own voice.
func (h *Handler) tajikSpeech(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Text string `json:"text"`
	}
	if err := h.bindJSON(r, &req); err != nil {
		h.respondError(w, http.StatusBadRequest, "bad json", "BAD_REQUEST", nil)
		return
	}
	text := strings.TrimSpace(req.Text)
	if text == "" || utf8.RuneCountInString(text) > 3000 {
		h.respondError(w, http.StatusBadRequest, "text is required (up to 3000 characters)", "BAD_REQUEST", nil)
		return
	}
	if !h.tajikVoice.Ready() {
		h.respondError(w, http.StatusServiceUnavailable, "voice is unavailable", "VOICE_UNAVAILABLE", nil)
		return
	}
	sum := sha256.Sum256([]byte(h.tajikVoice.Name() + "\n" + text))
	key := hex.EncodeToString(sum[:])
	if audio, ok := tajikSpoken.get(key); ok {
		writeTajikSpeech(w, audio)
		return
	}

	// A long answer is read in parts and may take longer than the server-wide limits.
	conn := http.NewResponseController(w)
	_ = conn.SetReadDeadline(time.Now().Add(75 * time.Second))
	_ = conn.SetWriteDeadline(time.Now().Add(75 * time.Second))
	// When the person moves on, the browser drops the request and the remaining parts are not paid for.
	ctx, cancel := context.WithTimeout(r.Context(), 60*time.Second)
	defer cancel()
	select {
	case tajikSlots <- struct{}{}:
		defer func() { <-tajikSlots }()
	case <-ctx.Done():
		h.respondError(w, http.StatusServiceUnavailable, "voice is busy", "VOICE_BUSY", nil)
		return
	}
	wav, err := h.tajikVoice.Speak(ctx, text)
	if err != nil {
		h.logger.Warn("Tajik speech failed", zap.Error(err))
		h.respondError(w, http.StatusServiceUnavailable, "voice is unavailable", "VOICE_UNAVAILABLE", nil)
		return
	}
	audio := smallerSpeech(ctx, wav)
	if len(audio) <= maxCachedSpeech {
		tajikSpoken.put(key, audio)
	}
	writeTajikSpeech(w, audio)
}

// smallerSpeech packs WAV into MP3 (about eight times less mobile traffic); without lame the WAV is sent.
func smallerSpeech(ctx context.Context, wav []byte) []byte {
	cmd := exec.CommandContext(ctx, "lame", "--quiet", "-m", "m", "-b", "48", "-", "-")
	cmd.Stdin = bytes.NewReader(wav)
	mp3, err := cmd.Output()
	if err != nil || len(mp3) == 0 {
		return wav
	}
	return mp3
}

func writeTajikSpeech(w http.ResponseWriter, audio []byte) {
	if bytes.HasPrefix(audio, []byte("RIFF")) {
		w.Header().Set("Content-Type", "audio/wav")
		_, _ = w.Write(audio)
		return
	}
	writeSpeech(w, audio)
}
