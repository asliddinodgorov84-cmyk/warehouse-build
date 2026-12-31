package handler

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"go.uber.org/zap"
)

const (
	speechVoice = "uz-UZ-SardorNeural"
	// edge-tts has no Tajik voice. Madina reads Tajik written in Uzbek letters. A Persian voice is not
	// used: it reads Tajik with an Iranian accent.
	tajikSpeechVoice = "uz-UZ-MadinaNeural"
	tajikSpeechRate  = "+15%"
)

// Two syntheses at a time keep the small Render instance responsive.
var speechSlots = make(chan struct{}, 2)

type speechCache struct {
	mu    sync.Mutex
	items map[string][]byte
	order []string
}

var spoken = &speechCache{items: map[string][]byte{}}

func (c *speechCache) get(key string) ([]byte, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	audio, ok := c.items[key]
	return audio, ok
}

func (c *speechCache) put(key string, audio []byte) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if _, ok := c.items[key]; ok {
		return
	}
	c.items[key] = audio
	c.order = append(c.order, key)
	if len(c.order) > 64 {
		delete(c.items, c.order[0])
		c.order = c.order[1:]
	}
}

// speech reads Uzbek (Latin script) text aloud with the uz-UZ-SardorNeural voice through the
// edge-tts tool installed in the Docker image. With lang=tg the text is Tajik and Madina reads it.
// TTS_COMMAND overrides the tool path.
func (h *Handler) speech(w http.ResponseWriter, r *http.Request) {
	text := strings.TrimSpace(r.URL.Query().Get("q"))
	if text == "" || utf8.RuneCountInString(text) > 3000 {
		h.respondError(w, http.StatusBadRequest, "text is required (up to 3000 characters)", "BAD_REQUEST", nil)
		return
	}
	voice := speechVoice
	if r.URL.Query().Get("lang") == "tg" {
		voice = tajikSpeechVoice
	}
	sum := sha256.Sum256([]byte(voice + "\n" + tajikSpeechRate + "\n" + text))
	key := hex.EncodeToString(sum[:])
	if audio, ok := spoken.get(key); ok {
		writeSpeech(w, audio)
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()
	select {
	case speechSlots <- struct{}{}:
		defer func() { <-speechSlots }()
	case <-ctx.Done():
		h.respondError(w, http.StatusServiceUnavailable, "voice is busy", "VOICE_BUSY", nil)
		return
	}

	dir, err := os.MkdirTemp("", "speech-")
	if err != nil {
		h.respondError(w, http.StatusServiceUnavailable, "voice is unavailable", "VOICE_UNAVAILABLE", nil)
		return
	}
	defer os.RemoveAll(dir)
	in := filepath.Join(dir, "in.txt")
	out := filepath.Join(dir, "out.mp3")
	if err := os.WriteFile(in, []byte(text), 0o600); err != nil {
		h.respondError(w, http.StatusServiceUnavailable, "voice is unavailable", "VOICE_UNAVAILABLE", nil)
		return
	}
	tool := strings.TrimSpace(os.Getenv("TTS_COMMAND"))
	if tool == "" {
		tool = "edge-tts"
	}
	args := []string{"--voice", voice, "--file", in, "--write-media", out}
	// Madina reads a little faster, and the page joins the lines, so a Tajik answer is not drawn out.
	if voice == tajikSpeechVoice {
		args = append(args, "--rate="+tajikSpeechRate)
	}
	cmd := exec.CommandContext(ctx, tool, args...)
	if output, err := cmd.CombinedOutput(); err != nil {
		h.logger.Warn("Speech synthesis failed", zap.Error(err), zap.String("output", strings.TrimSpace(string(output))))
		h.respondError(w, http.StatusServiceUnavailable, "voice is unavailable", "VOICE_UNAVAILABLE", nil)
		return
	}
	audio, err := os.ReadFile(out)
	if err != nil || len(audio) == 0 {
		h.respondError(w, http.StatusServiceUnavailable, "voice is unavailable", "VOICE_UNAVAILABLE", nil)
		return
	}
	spoken.put(key, audio)
	writeSpeech(w, audio)
}

func writeSpeech(w http.ResponseWriter, audio []byte) {
	w.Header().Set("Content-Type", "audio/mpeg")
	w.Header().Set("Cache-Control", "private, max-age=86400")
	_, _ = w.Write(audio)
}
