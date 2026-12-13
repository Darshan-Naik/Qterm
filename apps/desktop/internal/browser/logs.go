package browser

import (
	"encoding/json"
	"strings"
	"time"
)

const (
	maxConsoleEntries = 300
	maxNetworkEntries = 200
	maxLogText        = 4000
)

// ConsoleEntry is one console line, uncaught error or failed load.
type ConsoleEntry struct {
	Level  string `json:"level"`
	Text   string `json:"text"`
	Source string `json:"source,omitempty"`
	At     int64  `json:"at"`
}

// NetworkEntry summarizes one fetch or XHR the page made.
type NetworkEntry struct {
	ID     string  `json:"id"`
	Method string  `json:"method"`
	URL    string  `json:"url"`
	Status int     `json:"status"`
	Type   string  `json:"type"`
	Error  string  `json:"error,omitempty"`
	Size   int64   `json:"sizeBytes,omitempty"`
	Ms     float64 `json:"ms,omitempty"`
	At     int64   `json:"at"`
}

// Failed reports a request that got no response or an error status.
func (e NetworkEntry) Failed() bool { return e.Status == 0 || e.Status >= 400 || e.Error != "" }

// NetworkQuery filters what browser_network returns.
type NetworkQuery struct {
	FailedOnly  bool
	URLContains string
	Limit       int
	Clear       bool
}

// tabLogs holds a tab's recent console and network records. Both are ring
// buffers: appends are O(1) amortized and old entries fall off.
type tabLogs struct {
	console []ConsoleEntry
	network []NetworkEntry
}

func appendCapped[T any](list []T, item T, max int) []T {
	list = append(list, item)
	if len(list) > max {
		// Drop the oldest quarter at once so trimming stays amortized O(1).
		drop := len(list) - max + max/4
		list = append(list[:0], list[drop:]...)
	}
	return list
}

type pageMessage struct {
	K       string          `json:"k"`
	Level   string          `json:"level"`
	Text    string          `json:"text"`
	Source  string          `json:"source"`
	Favicon string          `json:"favicon"`
	Element json.RawMessage `json:"element"`
	NetworkEntry
}

// PageEvent is what a page message changed, for the app to pass on.
type PageEvent struct {
	// Kind is "console", "network", "meta", "pick" or "pick-cancel".
	Kind    string
	Element *NoteElement
}

// HandlePageMessage records a message a tab's page script posted. Element
// picks are only accepted when trusted (sent from the isolated world).
func (m *Manager) HandlePageMessage(tabID string, trusted bool, raw string) (PageEvent, bool) {
	var msg pageMessage
	if err := json.Unmarshal([]byte(raw), &msg); err != nil {
		return PageEvent{}, false
	}
	now := time.Now().UnixMilli()
	m.mu.Lock()
	defer m.mu.Unlock()
	tab, ok := m.tabs[tabID]
	if !ok {
		return PageEvent{}, false
	}
	switch msg.K {
	case "console":
		level := strings.ToLower(msg.Level)
		if level == "" {
			level = "log"
		}
		m.logsFor(tabID).console = appendCapped(m.logsFor(tabID).console, ConsoleEntry{
			Level: level, Text: clip(msg.Text, maxLogText), Source: msg.Source, At: now,
		}, maxConsoleEntries)
		return PageEvent{Kind: "console"}, true
	case "net":
		e := msg.NetworkEntry
		e.At = now
		e.URL = clip(e.URL, 2000)
		l := m.logsFor(tabID)
		l.network = appendCapped(l.network, e, maxNetworkEntries)
		return PageEvent{Kind: "network"}, true
	case "meta":
		if tab.Favicon == msg.Favicon {
			return PageEvent{}, false
		}
		tab.Favicon = msg.Favicon
		return PageEvent{Kind: "meta"}, true
	case "pick":
		if !trusted {
			return PageEvent{}, false
		}
		var el NoteElement
		if err := json.Unmarshal(msg.Element, &el); err != nil {
			return PageEvent{}, false
		}
		return PageEvent{Kind: "pick", Element: &el}, true
	case "pick-cancel":
		if !trusted {
			return PageEvent{}, false
		}
		return PageEvent{Kind: "pick-cancel"}, true
	}
	return PageEvent{}, false
}

// AddConsole records a line the app itself observed (a failed load).
func (m *Manager) AddConsole(tabID, level, text, source string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if _, ok := m.tabs[tabID]; !ok {
		return
	}
	l := m.logsFor(tabID)
	l.console = appendCapped(l.console, ConsoleEntry{
		Level: level, Text: clip(text, maxLogText), Source: source, At: time.Now().UnixMilli(),
	}, maxConsoleEntries)
}

// Console returns a tab's console, oldest first, emptying it when clear.
func (m *Manager) Console(tabID string, clear bool) ([]ConsoleEntry, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if _, ok := m.tabs[tabID]; !ok {
		return nil, errNoTab(tabID)
	}
	l := m.logsFor(tabID)
	out := append([]ConsoleEntry(nil), l.console...)
	if clear {
		l.console = nil
	}
	return out, nil
}

// Network returns a tab's requests, oldest first, filtered by q.
func (m *Manager) Network(tabID string, q NetworkQuery) ([]NetworkEntry, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if _, ok := m.tabs[tabID]; !ok {
		return nil, errNoTab(tabID)
	}
	l := m.logsFor(tabID)
	needle := strings.ToLower(strings.TrimSpace(q.URLContains))
	out := make([]NetworkEntry, 0, len(l.network))
	for _, e := range l.network {
		if q.FailedOnly && !e.Failed() {
			continue
		}
		if needle != "" && !strings.Contains(strings.ToLower(e.URL), needle) {
			continue
		}
		out = append(out, e)
	}
	if q.Limit > 0 && len(out) > q.Limit {
		out = out[len(out)-q.Limit:]
	}
	if q.Clear {
		l.network = nil
	}
	return out, nil
}

// ClearLogs empties a tab's recorded console and network buffers.
func (m *Manager) ClearLogs(tabID string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if l := m.logs[tabID]; l != nil {
		l.console = nil
		l.network = nil
	}
}

func (m *Manager) consoleErrorCount(tabID string) int {
	n := 0
	for _, e := range m.logsFor(tabID).console {
		if e.Level == "error" {
			n++
		}
	}
	return n
}

func (m *Manager) logsFor(tabID string) *tabLogs {
	l := m.logs[tabID]
	if l == nil {
		l = &tabLogs{}
		m.logs[tabID] = l
	}
	return l
}

func clip(s string, n int) string {
	if len(s) <= n {
		return s
	}
	return s[:n]
}
