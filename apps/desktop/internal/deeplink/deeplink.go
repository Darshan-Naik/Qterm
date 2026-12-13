// Package deeplink parses qterm:// URLs into in-app actions.
package deeplink

import (
	"net/url"
	"strings"
)

// Action is one deep-link target the UI can honor.
type Action struct {
	Kind      string `json:"kind"` // session | project | panel
	SessionID string `json:"sessionId,omitempty"`
	ProjectID string `json:"projectId,omitempty"`
	Panel     string `json:"panel,omitempty"`
	Raw       string `json:"raw,omitempty"`
}

// Parse turns a qterm:// URL (or bare path) into an Action.
// Supported:
//
//	qterm://session/<id>
//	qterm://project/<id>
//	qterm://panel/review?projectId=
//	qterm://panel/diff?...
//	qterm://panel/browser?projectId=
//	qterm://panel/session?sessionId=
func Parse(raw string) (Action, bool) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return Action{}, false
	}
	u, err := url.Parse(raw)
	if err != nil || u == nil {
		return Action{}, false
	}
	scheme := strings.ToLower(u.Scheme)
	if scheme != "" && scheme != "qterm" {
		return Action{}, false
	}
	host := strings.ToLower(strings.Trim(u.Host, "/"))
	path := strings.Trim(u.Path, "/")
	parts := splitPath(path)

	switch host {
	case "session":
		id := first(parts)
		if id == "" {
			id = strings.TrimSpace(u.Query().Get("id"))
		}
		if id == "" {
			return Action{}, false
		}
		return Action{Kind: "session", SessionID: id, Raw: raw}, true
	case "project":
		id := first(parts)
		if id == "" {
			id = strings.TrimSpace(u.Query().Get("id"))
		}
		if id == "" {
			return Action{}, false
		}
		return Action{Kind: "project", ProjectID: id, Raw: raw}, true
	case "panel":
		panel := first(parts)
		if panel == "" {
			panel = strings.TrimSpace(u.Query().Get("kind"))
		}
		panel = strings.ToLower(panel)
		switch panel {
		case "review", "diff", "browser", "session":
			return Action{
				Kind:      "panel",
				Panel:     panel,
				ProjectID: strings.TrimSpace(u.Query().Get("projectId")),
				SessionID: strings.TrimSpace(u.Query().Get("sessionId")),
				Raw:       raw,
			}, true
		default:
			return Action{}, false
		}
	case "":
		// qterm:/session/id or path-only after strip
		if len(parts) >= 2 {
			switch strings.ToLower(parts[0]) {
			case "session":
				return Action{Kind: "session", SessionID: parts[1], Raw: raw}, true
			case "project":
				return Action{Kind: "project", ProjectID: parts[1], Raw: raw}, true
			}
		}
	}
	return Action{}, false
}

func splitPath(path string) []string {
	if path == "" {
		return nil
	}
	raw := strings.Split(path, "/")
	out := make([]string, 0, len(raw))
	for _, p := range raw {
		p = strings.TrimSpace(p)
		if p != "" {
			out = append(out, p)
		}
	}
	return out
}

func first(parts []string) string {
	if len(parts) == 0 {
		return ""
	}
	return parts[0]
}
