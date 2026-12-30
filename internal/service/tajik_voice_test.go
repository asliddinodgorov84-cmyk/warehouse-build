package service

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
	"unicode/utf8"

	"warehouse/config"
)

func testWAV(t *testing.T, sound string) []byte {
	t.Helper()
	format := "\x01\x00\x01\x00\xc0\x5d\x00\x00\x80\xbb\x00\x00\x02\x00\x10\x00"
	return []byte("RIFF\x00\x00\x00\x00WAVEfmt \x10\x00\x00\x00" + format + "LIST\x02\x00\x00\x00abdata\xff\xff\xff\xff" + sound)
}

func voiceServer(t *testing.T, answer func(call int, text string) (int, []byte)) (*TajikVoice, *[]map[string]string) {
	t.Helper()
	var sent []map[string]string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body := map[string]string{}
		_ = json.NewDecoder(r.Body).Decode(&body)
		body["auth"] = r.Header.Get("Authorization")
		sent = append(sent, body)
		status, reply := answer(len(sent), body["text"])
		w.WriteHeader(status)
		_, _ = io.Copy(w, bytes.NewReader(reply))
	}))
	t.Cleanup(server.Close)
	voice := NewTajikVoice(&config.TajikVoiceConfig{APIKey: "k"})
	voice.url, voice.pause = server.URL, time.Millisecond
	return voice, &sent
}

func TestTajikVoiceJoinsParts(t *testing.T) {
	voice, sent := voiceServer(t, func(call int, _ string) (int, []byte) {
		return 200, testWAV(t, strings.Repeat(string(rune('a'+call-1)), 4))
	})
	text := strings.Repeat("Дар анбор сад халта мондааст. ", 12)
	audio, err := voice.Speak(context.Background(), text)
	if err != nil {
		t.Fatal(err)
	}
	if len(*sent) != 2 || !bytes.HasSuffix(audio, []byte("data\x08\x00\x00\x00aaaabbbb")) {
		t.Fatalf("%d calls, audio %q", len(*sent), audio)
	}
	first := (*sent)[0]
	if first["auth"] != "Bearer k" || first["model"] != "saidzoda-voice-tg" || first["lang"] != "tg" || first["format"] != "wav" {
		t.Fatalf("request %v", first)
	}
	if _, ok := first["voice"]; ok {
		t.Fatal("the default voice must not be named")
	}
}

func TestTajikVoiceRetriesOnlyShortRefusals(t *testing.T) {
	voice, sent := voiceServer(t, func(call int, _ string) (int, []byte) {
		if call == 1 {
			return 503, []byte(`{"error":"credits_busy"}`)
		}
		return 200, testWAV(t, "aa")
	})
	if _, err := voice.Speak(context.Background(), "Салом"); err != nil || len(*sent) != 2 {
		t.Fatalf("err %v after %d calls", err, len(*sent))
	}
	for _, refusal := range []string{`{"error":"credits_exhausted"}`, `{"error":"key_limit"}`, `{"error":"starting","eta_sec":40}`} {
		voice, sent = voiceServer(t, func(int, string) (int, []byte) { return 429, []byte(refusal) })
		if _, err := voice.Speak(context.Background(), "Салом"); err == nil || len(*sent) != 1 {
			t.Fatalf("%s: err %v after %d calls", refusal, err, len(*sent))
		}
	}
}

func TestTajikVoiceWithoutKey(t *testing.T) {
	if _, err := NewTajikVoice(&config.TajikVoiceConfig{}).Speak(context.Background(), "Салом"); !errors.Is(err, ErrTajikNoKey) {
		t.Fatalf("got %v", err)
	}
}

func TestSpeechParts(t *testing.T) {
	for _, text := range []string{
		"Салом!",
		strings.Repeat("Рустам панҷсад ҳазор сум қарз дорад, ваъда додааст. ", 9),
		strings.Repeat("халта, ", 90),
		strings.Repeat("ҳазор ", 90),
		strings.Repeat("ҳ", 450),
	} {
		parts := speechParts(text, 200)
		for _, part := range parts {
			if n := utf8.RuneCountInString(part); n == 0 || n > 200 {
				t.Errorf("part of %d characters: %q", n, part)
			}
		}
		if got, want := strings.Join(parts, ""), strings.TrimSpace(text); strings.ReplaceAll(got, " ", "") != strings.ReplaceAll(want, " ", "") {
			t.Errorf("text changed: %q", got)
		}
	}
}
