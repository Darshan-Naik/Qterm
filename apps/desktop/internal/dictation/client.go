// Package dictation drives the native speech-to-text helper.
package dictation

import (
	"os"
	"sync"
	"time"

	"qterm/internal/helperproc"
)

const idleStop = 5 * time.Minute

// Status is what the UI shows for microphone / speech grants.
type Status struct {
	Available  bool   `json:"available"`
	Supported  bool   `json:"supported"`
	Microphone string `json:"microphone"`
	Speech     string `json:"speech"`
	OnDevice   bool   `json:"onDevice"`
	Locale     string `json:"locale"`
}

// StartResult is the outcome of Start.
type StartResult struct {
	OK      bool    `json:"ok"`
	Message string  `json:"message,omitempty"`
	Denied  string  `json:"denied,omitempty"`
	Status  *Status `json:"status,omitempty"`
}

// Event is forwarded to the UI (partial / final / level / error).
type Event struct {
	Type    string  `json:"type"`
	Text    string  `json:"text,omitempty"`
	Value   float64 `json:"value,omitempty"`
	Message string  `json:"message,omitempty"`
}

// Service owns the helper and emits recognition events.
type Service struct {
	mu       sync.Mutex
	client   *helperproc.Client
	override string
	helper   string
	locale   string
	onEvent  func(Event)
	idle     *time.Timer
}

// New builds a dictation service.
func New() *Service {
	s := &Service{locale: "en-US"}
	if v := os.Getenv("QTERM_DICTATION_HELPER"); v != "" {
		s.override = v
	}
	return s
}

// SetLocale sets the recognition locale (system locale when empty).
func (s *Service) SetLocale(locale string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if locale != "" {
		s.locale = locale
	}
}

// SetOnEvent registers the UI callback.
func (s *Service) SetOnEvent(fn func(Event)) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.onEvent = fn
}

// SetHelperPath overrides binary discovery (tests).
func (s *Service) SetHelperPath(path string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.override = path
	s.helper = ""
	if s.client != nil {
		s.client.Stop()
		s.client = nil
	}
}

// Available reports whether a helper binary is present.
func (s *Service) Available() bool {
	return s.helperPath() != ""
}

// Stop tears down the helper.
func (s *Service) Stop() {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.idle != nil {
		s.idle.Stop()
		s.idle = nil
	}
	if s.client != nil {
		s.client.Stop()
		s.client = nil
	}
}

// Status asks the helper (or returns unavailable).
func (s *Service) Status() Status {
	if !s.Available() {
		return Status{Available: false, Microphone: "not-asked", Speech: "not-asked"}
	}
	result, err := s.call("status", map[string]any{"locale": s.localeLocked()})
	if err != nil {
		return Status{Available: true, Microphone: "not-asked", Speech: "not-asked"}
	}
	return toStatus(result)
}

// RequestAccess prompts for microphone / speech when unset.
func (s *Service) RequestAccess() Status {
	result, err := s.call("request", map[string]any{"locale": s.localeLocked()})
	if err != nil {
		return s.Status()
	}
	return toStatus(result)
}

// Start begins listening.
func (s *Service) Start() StartResult {
	result, err := s.call("start", map[string]any{"locale": s.localeLocked()})
	if err != nil {
		out := StartResult{OK: false, Message: err.Error()}
		if he, ok := err.(*helperproc.Error); ok {
			switch he.Code {
			case "microphone_denied":
				out.Denied = "microphone"
			case "speech_denied":
				out.Denied = "speech"
			}
			out.Message = he.Message
		}
		return out
	}
	st := toStatus(result)
	return StartResult{OK: true, Status: &st}
}

// StopListening ends audio; the final transcript arrives as an event.
func (s *Service) StopListening() {
	s.mu.Lock()
	live := s.client != nil
	s.mu.Unlock()
	if !live {
		return
	}
	_, _ = s.call("stop", map[string]any{})
}

func (s *Service) call(method string, params map[string]any) (map[string]any, error) {
	c, err := s.ensure()
	if err != nil {
		return nil, err
	}
	s.bumpIdle()
	return c.Call(method, params)
}

func (s *Service) ensure() (*helperproc.Client, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.client != nil {
		return s.client, nil
	}
	path := s.helperPathLocked()
	if path == "" {
		return nil, &helperproc.Error{Code: "unavailable", Message: "Dictation is not available in this build."}
	}
	s.client = &helperproc.Client{
		Name:    "Dictation",
		Path:    path,
		Timeout: 120 * time.Second,
		OnEvent: s.forwardEvent,
	}
	return s.client, nil
}

func (s *Service) forwardEvent(ev helperproc.Event) {
	s.mu.Lock()
	cb := s.onEvent
	s.mu.Unlock()
	if cb == nil {
		return
	}
	typ, _ := ev["event"].(string)
	switch typ {
	case "partial", "final":
		text, _ := ev["text"].(string)
		cb(Event{Type: typ, Text: text})
	case "level":
		val, _ := ev["value"].(float64)
		cb(Event{Type: "level", Value: val})
	case "error":
		msg, _ := ev["message"].(string)
		cb(Event{Type: "error", Message: msg})
	}
}

func (s *Service) bumpIdle() {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.idle != nil {
		s.idle.Stop()
	}
	s.idle = time.AfterFunc(idleStop, func() { s.Stop() })
}

func (s *Service) localeLocked() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.locale
}

func (s *Service) helperPath() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.helperPathLocked()
}

func (s *Service) helperPathLocked() string {
	if s.override != "" {
		if _, err := os.Stat(s.override); err == nil {
			return s.override
		}
		return ""
	}
	if s.helper != "" {
		if _, err := os.Stat(s.helper); err == nil {
			return s.helper
		}
		s.helper = ""
	}
	s.helper = findHelper()
	return s.helper
}

func toStatus(result map[string]any) Status {
	return Status{
		Available:  true,
		Supported:  result["hostSupported"] == true,
		Microphone: stateOf(result["microphone"]),
		Speech:     stateOf(result["speech"]),
		OnDevice:   result["onDevice"] == true,
		Locale:     stringOf(result["locale"]),
	}
}

func stateOf(v any) string {
	s, _ := v.(string)
	if s == "granted" || s == "denied" {
		return s
	}
	return "not-asked"
}

func stringOf(v any) string {
	s, _ := v.(string)
	return s
}
