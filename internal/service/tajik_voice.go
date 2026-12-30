package service

import (
	"bytes"
	"context"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"warehouse/config"
)

const (
	tajikVoiceModel = "saidzoda-voice-tg"
	// The free Saidzoda plan takes at most 200 characters per call, so long answers are read in parts.
	tajikPartRunes = 200
	tajikMaxPause  = 10 * time.Second
)

var ErrTajikNoKey = errors.New("tajik voice key is not set")

// TajikVoice reads Tajik text aloud through Saidzoda AI. The key stays on the server.
type TajikVoice struct {
	key    string
	voice  string
	url    string
	client *http.Client
	pause  time.Duration
}

func NewTajikVoice(cfg *config.TajikVoiceConfig) *TajikVoice {
	return &TajikVoice{
		key:    strings.TrimSpace(cfg.APIKey),
		voice:  strings.TrimSpace(cfg.Voice),
		url:    "https://api.ai.saidzoda.com/api/v1/tts",
		client: &http.Client{Timeout: 40 * time.Second},
		pause:  2 * time.Second,
	}
}

func (s *TajikVoice) Ready() bool { return s != nil && s.key != "" }

// Name tells voices apart, so cached audio is not reused after a change.
func (s *TajikVoice) Name() string { return tajikVoiceModel + "/" + s.voice }

// Speak returns one WAV file. Parts go one by one: the plan allows a single request at a time.
func (s *TajikVoice) Speak(ctx context.Context, text string) ([]byte, error) {
	if !s.Ready() {
		return nil, ErrTajikNoKey
	}
	var parts [][]byte
	for _, piece := range speechParts(text, tajikPartRunes) {
		audio, err := s.part(ctx, piece)
		if err != nil {
			return nil, err
		}
		parts = append(parts, audio)
	}
	return joinWAV(parts)
}

// part retries only the short-lived refusals; a spent limit fails at once.
func (s *TajikVoice) part(ctx context.Context, text string) ([]byte, error) {
	for attempt := 1; ; attempt++ {
		audio, wait, err := s.call(ctx, text)
		if err == nil || wait == 0 || attempt == 3 || wait > tajikMaxPause {
			return audio, err
		}
		select {
		case <-time.After(wait):
		case <-ctx.Done():
			return nil, ctx.Err()
		}
	}
}

func (s *TajikVoice) call(ctx context.Context, text string) ([]byte, time.Duration, error) {
	payload := map[string]string{"model": tajikVoiceModel, "lang": "tg", "text": text, "format": "wav"}
	if s.voice != "" {
		payload["voice"] = s.voice
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return nil, 0, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, s.url, bytes.NewReader(body))
	if err != nil {
		return nil, 0, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+s.key)
	resp, err := s.client.Do(req)
	if err != nil {
		return nil, 0, err
	}
	defer resp.Body.Close()
	audio, err := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
	if err != nil {
		return nil, 0, err
	}
	if resp.StatusCode == http.StatusOK {
		return audio, 0, nil
	}
	var refusal struct {
		Code       string  `json:"error"`
		RetryAfter float64 `json:"retry_after"`
		ETA        float64 `json:"eta_sec"`
	}
	_ = json.Unmarshal(audio, &refusal)
	err = fmt.Errorf("saidzoda %d %s", resp.StatusCode, refusal.Code)
	switch refusal.Code {
	case "busy", "credits_busy", "account_busy", "starting":
		seconds := max(refusal.RetryAfter, refusal.ETA)
		return nil, max(s.pause, time.Duration(seconds*float64(time.Second))), err
	}
	return nil, 0, err
}

// speechParts cuts at the end of a sentence, else at a comma, else between words.
func speechParts(text string, limit int) []string {
	var parts []string
	rest := []rune(strings.TrimSpace(text))
	for len(rest) > limit {
		cut := 0
		for _, marks := range []string{".!?", ",:;", ""} {
			for i := limit - 1; i >= limit/3; i-- {
				if rest[i+1] == ' ' && (marks == "" || strings.ContainsRune(marks, rest[i])) {
					cut = i + 1
					break
				}
			}
			if cut > 0 {
				break
			}
		}
		if cut == 0 {
			cut = limit
		}
		parts = append(parts, string(rest[:cut]))
		rest = []rune(strings.TrimSpace(string(rest[cut:])))
	}
	if len(rest) > 0 {
		parts = append(parts, string(rest))
	}
	return parts
}

// joinWAV puts the sound of several files with the same format under one header.
func joinWAV(files [][]byte) ([]byte, error) {
	var format, sound []byte
	for _, file := range files {
		f, data, err := splitWAV(file)
		if err != nil {
			return nil, err
		}
		if format == nil {
			format = f
		} else if !bytes.Equal(format, f) {
			return nil, errors.New("speech parts have different formats")
		}
		sound = append(sound, data...)
	}
	if len(sound) == 0 {
		return nil, errors.New("speech is empty")
	}
	var out bytes.Buffer
	size := func(n int) { _ = binary.Write(&out, binary.LittleEndian, uint32(n)) }
	out.WriteString("RIFF")
	size(4 + 8 + len(format) + 8 + len(sound))
	out.WriteString("WAVEfmt ")
	size(len(format))
	out.Write(format)
	out.WriteString("data")
	size(len(sound))
	out.Write(sound)
	return out.Bytes(), nil
}

func splitWAV(file []byte) (format, sound []byte, err error) {
	if len(file) < 12 || string(file[:4]) != "RIFF" || string(file[8:12]) != "WAVE" {
		return nil, nil, errors.New("speech is not a WAV file")
	}
	for at := 12; at+8 <= len(file); {
		name := string(file[at : at+4])
		start := at + 8
		// Streamed files may carry a placeholder size, so it never goes past the end.
		end := min(uint64(start)+uint64(binary.LittleEndian.Uint32(file[at+4:start])), uint64(len(file)))
		switch name {
		case "fmt ":
			format = file[start:end]
		case "data":
			if format == nil {
				return nil, nil, errors.New("WAV has no format")
			}
			return format, file[start:end], nil
		}
		at = int(end + end%2)
	}
	return nil, nil, errors.New("WAV has no sound")
}
