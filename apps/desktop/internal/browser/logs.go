package browser

import (
	"encoding/json"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"time"
)

const (
	maxConsoleEntries = 300
	maxNetworkEntries = 200
	maxLogText        = 4000
	maxHeaderValue    = 500
	maxBodyText       = 256 << 10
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
	// Pending requests have not been answered yet.
	Pending bool `json:"pending,omitempty"`
}

// cancelledRequest is the error of a request the page itself gave up on.
const cancelledRequest = "cancelled"

// Failed reports a request that got no response or an error status. One still
// waiting, or that the page gave up on, has not failed.
func (e NetworkEntry) Failed() bool {
	if e.Pending || e.Error == cancelledRequest {
		return false
	}
	return e.Status == 0 || e.Status >= 400 || e.Error != ""
}

// NetworkDetail is one request in full. Credentials are blanked.
type NetworkDetail struct {
	NetworkEntry
	RequestHeaders  map[string]string `json:"requestHeaders"`
	ResponseHeaders map[string]string `json:"responseHeaders"`
	PostData        string            `json:"postData,omitempty"`
	Body            string            `json:"body,omitempty"`
	// BodyNote says why there is no body.
	BodyNote string `json:"bodyNote,omitempty"`
}

// secretHeader matches headers whose value would hand over a login if it
// reached a transcript.
var secretHeader = regexp.MustCompile(`(?i)^(authorization|proxy-authorization|cookie|set-cookie|x-api-key|x-auth-token|x-csrf-token)$`)

func blankSecrets(headers map[string]string) map[string]string {
	out := make(map[string]string, len(headers))
	for name, value := range headers {
		if secretHeader.MatchString(name) {
			value = "(hidden)"
		}
		out[name] = clip(value, maxHeaderValue)
	}
	return out
}

// noteRequest records a request, or what became of one already listed.
func (l *tabLogs) noteRequest(e NetworkEntry) {
	for i := len(l.network) - 1; i >= 0; i-- {
		if l.network[i].ID == e.ID {
			e.At = l.network[i].At
			l.network[i] = e
			return
		}
	}
	l.network = appendCapped(l.network, e, maxNetworkEntries)
}

// dropPendingBefore marks what earlier pages were still waiting for as given
// up on: nothing will report on it any more.
func (l *tabLogs) dropPendingBefore(page string) {
	if page == "" {
		return
	}
	for i := range l.network {
		if e := &l.network[i]; e.Pending && !strings.HasPrefix(e.ID, page+"-") {
			e.Pending, e.Error = false, cancelledRequest
		}
	}
}

// NetworkDetail returns one request of a tab in full. Headers and bodies are
// kept by the page that made it, so they go when it does.
func (m *Manager) NetworkDetail(tabID, requestID string) (NetworkDetail, error) {
	entries, err := m.Network(tabID, NetworkQuery{})
	if err != nil {
		return NetworkDetail{}, err
	}
	i := slices.IndexFunc(entries, func(e NetworkEntry) bool { return e.ID == requestID })
	if i < 0 {
		return NetworkDetail{}, fmt.Errorf("No request %q in this tab's network log. Use browser_network to list them.", requestID)
	}
	surface, err := m.surfaceFor(tabID)
	if err != nil {
		return NetworkDetail{}, err
	}
	out := NetworkDetail{BodyNote: "No longer held: the page has moved on since."}
	body := script("return window.__qtermNet ? window.__qtermNet(p.id) : null;", map[string]string{"id": requestID})
	if raw, err := surface.Eval(tabID, body, true, defaultEvalTimeout); err == nil && len(raw) > 0 && string(raw) != "null" {
		out.BodyNote = ""
		_ = json.Unmarshal(raw, &out)
	}
	out.NetworkEntry = entries[i]
	out.PostData, out.Body = clip(out.PostData, maxBodyText), clip(out.Body, maxBodyText)
	out.RequestHeaders, out.ResponseHeaders = blankSecrets(out.RequestHeaders), blankSecrets(out.ResponseHeaders)
	return out, nil
}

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
	// errors counts every error seen, also ones since dropped or cleared.
	errors int
}

func (l *tabLogs) addConsole(e ConsoleEntry) {
	if e.Level == "error" {
		l.errors++
	}
	l.console = appendCapped(l.console, e, maxConsoleEntries)
}

// errorsSince returns the last errors logged after the count was seen.
func (l *tabLogs) errorsSince(seen, limit int) []string {
	left := min(l.errors-seen, limit)
	var out []string
	for i := len(l.console) - 1; i >= 0 && left > 0; i-- {
		if l.console[i].Level == "error" {
			out = append(out, l.console[i].Text)
			left--
		}
	}
	slices.Reverse(out)
	return out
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
	// Page names the document the message came from; its requests' ids start
	// with it.
	Page string `json:"page"`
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
		m.logsFor(tabID).addConsole(ConsoleEntry{
			Level: level, Text: clip(msg.Text, maxLogText), Source: msg.Source, At: now,
		})
		return PageEvent{Kind: "console"}, true
	case "net":
		e := msg.NetworkEntry
		e.At = now
		e.URL = clip(e.URL, 2000)
		m.logsFor(tabID).noteRequest(e)
		return PageEvent{Kind: "network"}, true
	case "meta":
		m.logsFor(tabID).dropPendingBefore(msg.Page)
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
	m.logsFor(tabID).addConsole(ConsoleEntry{
		Level: level, Text: clip(text, maxLogText), Source: source, At: time.Now().UnixMilli(),
	})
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

// ClearLog empties one of a tab's logs, "console" or "network".
func (m *Manager) ClearLog(tabID, log string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	l := m.logs[tabID]
	switch {
	case l == nil:
	case log == "console":
		l.console = nil
	case log == "network":
		l.network = nil
	}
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
	return strings.ToValidUTF8(s[:n], "")
}
