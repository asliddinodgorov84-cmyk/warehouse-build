package handler

import (
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"testing"

	"go.uber.org/zap"
)

func TestSpeechVoiceByLanguage(t *testing.T) {
	tool := filepath.Join(t.TempDir(), "tts")
	// The fake tool writes the voice name instead of sound: $2 is --voice, $6 is --write-media.
	if err := os.WriteFile(tool, []byte("#!/bin/sh\nprintf %s \"$2\" > \"$6\"\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("TTS_COMMAND", tool)
	h := &Handler{logger: zap.NewNop()}
	// The same text in both languages also proves that the cache keeps the voices apart.
	for _, c := range []struct{ lang, voice string }{
		{"", "uz-UZ-SardorNeural"}, {"tg", "uz-UZ-MadinaNeural"}, {"fa", "fa-IR-DilaraNeural"}, {"", "uz-UZ-SardorNeural"}, {"xx", "uz-UZ-SardorNeural"},
	} {
		w := httptest.NewRecorder()
		h.speech(w, httptest.NewRequest("GET", "/tts?"+url.Values{"q": {"salom"}, "lang": {c.lang}}.Encode(), nil))
		if w.Code != 200 || w.Body.String() != c.voice {
			t.Errorf("lang %q: %d %q", c.lang, w.Code, w.Body.String())
		}
	}
}
