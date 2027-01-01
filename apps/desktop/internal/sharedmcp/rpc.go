package sharedmcp

import (
	"bufio"
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"strconv"
	"strings"
	"sync"
)

const (
	// legacyVersion is the last protocol with a handshake and sessions, and
	// what the app itself speaks when it asks a server something.
	legacyVersion   = "2025-11-25"
	protocolVersion = "2026-07-28"
	metaVersion     = "io.modelcontextprotocol/protocolVersion"

	codeServer   = -32000
	codeNoMethod = -32601
)

// message is a JSON-RPC message, read as far as passing it on takes.
type message struct {
	raw    []byte
	ID     json.RawMessage `json:"id"`
	Method string          `json:"method"`
	Params json.RawMessage `json:"params"`
	Result json.RawMessage `json:"result"`
	Error  json.RawMessage `json:"error"`
}

func (m message) hasID() bool      { return len(m.ID) > 0 && string(m.ID) != "null" }
func (m message) isRequest() bool  { return m.Method != "" && m.hasID() }
func (m message) isResponse() bool { return m.Method == "" && (len(m.Result) > 0 || len(m.Error) > 0) }

// readMessages reads one message, or a batch of them. Each comes out on a line
// of its own, whatever way it was written.
func readMessages(raw []byte) ([]message, error) {
	raw = bytes.TrimSpace(raw)
	if len(raw) > 0 && raw[0] == '[' {
		var parts []json.RawMessage
		if err := json.Unmarshal(raw, &parts); err != nil {
			return nil, err
		}
		var out []message
		for _, part := range parts {
			more, err := readMessages(part)
			if err != nil {
				return nil, err
			}
			out = append(out, more...)
		}
		return out, nil
	}
	var m message
	if err := json.Unmarshal(raw, &m); err != nil {
		return nil, err
	}
	m.raw = raw
	if bytes.ContainsAny(raw, "\r\n") {
		var line bytes.Buffer
		if err := json.Compact(&line, raw); err != nil {
			return nil, err
		}
		m.raw = line.Bytes()
	}
	return []message{m}, nil
}

// newer is the protocol version a message names itself: one from after the
// handshake was dropped ("" for the rest).
func (m message) newer() string {
	var p struct {
		Meta map[string]json.RawMessage `json:"_meta"`
	}
	if len(m.Params) == 0 || json.Unmarshal(m.Params, &p) != nil {
		return ""
	}
	var version string
	_ = json.Unmarshal(p.Meta[metaVersion], &version)
	return version
}

func mustJSON(v any) []byte {
	b, _ := json.Marshal(v)
	return b
}

func failure(id json.RawMessage, code int, text string) []byte {
	return mustJSON(map[string]any{"jsonrpc": "2.0", "id": id, "error": map[string]any{"code": code, "message": text}})
}

func success(id json.RawMessage, result any) []byte {
	return mustJSON(map[string]any{"jsonrpc": "2.0", "id": id, "result": result})
}

// helloFor is the app's own handshake.
func helloFor(id, version string) []byte {
	return mustJSON(map[string]any{"jsonrpc": "2.0", "id": json.RawMessage(id), "method": "initialize", "params": map[string]any{
		"protocolVersion": version, "capabilities": map[string]any{},
		"clientInfo": map[string]any{"name": clientName, "version": "1"},
	}})
}

var ready = []byte(`{"jsonrpc":"2.0","method":"notifications/initialized"}`)

// lines writes messages to the agent, one a line.
type lines struct {
	mu sync.Mutex
	w  io.Writer
}

func (l *lines) write(raw []byte) {
	l.mu.Lock()
	defer l.mu.Unlock()
	_, _ = l.w.Write(append(raw[:len(raw):len(raw)], '\n'))
}

// event is one server-sent event.
type event struct {
	kind, id string
	retry    int // milliseconds, -1 when it didn't say
	data     []byte
}

// readEvents hands each event of a stream to each, until that returns false or
// the stream ends. A line may be of any length.
func readEvents(r io.Reader, each func(event) bool) error {
	br := bufio.NewReaderSize(r, 64<<10)
	now, some := event{retry: -1}, false
	for first := true; ; first = false {
		line, err := br.ReadBytes('\n')
		if first {
			line = bytes.TrimPrefix(line, []byte("\xef\xbb\xbf"))
		}
		if err != nil {
			// One cut off in the middle doesn't count.
			if errors.Is(err, io.EOF) {
				return nil
			}
			return err
		}
		line = bytes.TrimRight(line, "\r\n")
		if len(line) == 0 {
			if some && !each(now) {
				return nil
			}
			now, some = event{retry: -1}, false
			continue
		}
		field, value, _ := bytes.Cut(line, []byte(":"))
		value = bytes.TrimPrefix(value, []byte(" "))
		some = some || len(field) > 0
		switch string(field) {
		case "event":
			now.kind = string(value)
		case "id":
			now.id = string(value)
		case "retry":
			if n, err := strconv.Atoi(string(value)); err == nil && n >= 0 {
				now.retry = n
			}
		case "data":
			if now.data != nil {
				now.data = append(now.data, '\n')
			}
			now.data = append(now.data, value...)
			if now.data == nil {
				now.data = []byte{}
			}
		}
	}
}

// says reports an event that carries a message, rather than one that only keeps
// the stream open.
func (e event) says() bool {
	return (e.kind == "" || e.kind == "message") && len(bytes.TrimSpace(e.data)) > 0
}

// plainError is the message of a JSON-RPC error.
func plainError(raw json.RawMessage) string {
	var e struct {
		Message string `json:"message"`
	}
	if json.Unmarshal(raw, &e) != nil || strings.TrimSpace(e.Message) == "" {
		return "It answered with an error."
	}
	return e.Message
}
