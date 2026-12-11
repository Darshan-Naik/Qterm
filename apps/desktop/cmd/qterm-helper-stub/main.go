// Command qterm-helper-stub speaks the native helper JSON-line protocol on
// Linux CI so computer-use / dictation wiring can be exercised without macOS.
package main

import (
	"bufio"
	"encoding/json"
	"os"
)

func main() {
	sc := bufio.NewScanner(os.Stdin)
	sc.Buffer(make([]byte, 0, 64*1024), 1024*1024)
	enc := json.NewEncoder(os.Stdout)
	for sc.Scan() {
		var req struct {
			ID     any            `json:"id"`
			Method string         `json:"method"`
			Params map[string]any `json:"params"`
		}
		if err := json.Unmarshal(sc.Bytes(), &req); err != nil || req.Method == "" {
			continue
		}
		switch req.Method {
		case "status":
			_ = enc.Encode(map[string]any{
				"id": req.ID, "ok": true,
				"result": map[string]any{
					"accessibility":   false,
					"screenRecording": false,
					"screenLocked":    false,
					"backgroundInput": false,
					"hostSupported":   true,
					"microphone":      "granted",
					"speech":          "granted",
					"locale":          "en-US",
					"supported":       true,
					"available":       true,
					"onDevice":        false,
					"stub":            true,
				},
			})
		case "request", "start":
			_ = enc.Encode(map[string]any{
				"id": req.ID, "ok": true,
				"result": map[string]any{
					"hostSupported": true,
					"microphone":    "granted",
					"speech":        "granted",
					"locale":        "en-US",
					"onDevice":      false,
					"stub":          true,
				},
			})
			if req.Method == "start" {
				_ = enc.Encode(map[string]any{"event": "partial", "text": "hello from stub"})
				_ = enc.Encode(map[string]any{"event": "final", "text": "hello from stub"})
			}
		case "stop":
			_ = enc.Encode(map[string]any{"id": req.ID, "ok": true, "result": map[string]any{}})
		case "list_apps":
			_ = enc.Encode(map[string]any{
				"id": req.ID, "ok": true,
				"result": map[string]any{"apps": []any{}, "stub": true},
			})
		case "open_app", "get_state", "click", "drag", "scroll", "type", "key", "set_value", "wait":
			_ = enc.Encode(map[string]any{
				"id": req.ID, "ok": false,
				"error": map[string]any{
					"code":    "unsupported",
					"message": "This Linux stub cannot operate apps. Use a macOS build with the native helper.",
				},
			})
		default:
			_ = enc.Encode(map[string]any{
				"id": req.ID, "ok": false,
				"error": map[string]any{"code": "bad_request", "message": "Unknown method."},
			})
		}
	}
}
