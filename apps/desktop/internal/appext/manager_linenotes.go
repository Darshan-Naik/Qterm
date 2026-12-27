package appext

import (
	"sort"
	"strings"
	"time"
)

// LineNoteTimeout bounds each extension's answer; the viewer asks on every
// move to another line, so a slow one is skipped rather than waited on.
const LineNoteTimeout = 5 * time.Second

const (
	maxLineNoteText  = 200
	maxLineNoteHover = 8000
)

// lineNoteProviders are the running extensions that write line notes and
// may read files.
func (m *Manager) lineNoteProviders() []string {
	var ids []string
	for _, ext := range m.registry.All() {
		active := m.registry.Active(ext.ID)
		if active == nil || active.Manifest.Contributes.Editor == nil || !active.Manifest.Contributes.Editor.LineNotes {
			continue
		}
		worker := m.registry.WorkerOf(ext.ID)
		if !m.registry.HasGrant(ext.ID, "files:read") || worker == nil || !worker.Ready() {
			continue
		}
		ids = append(ids, ext.ID)
	}
	sort.Strings(ids)
	return ids
}

// LineNote is the note for the line the cursor is on, from the first
// extension that writes one and has an answer. nil when none does.
func (m *Manager) LineNote(req LineNoteRequest) *LineNote {
	if m == nil || m.workers == nil || req.Line <= 0 || strings.TrimSpace(req.Path) == "" {
		return nil
	}
	payload := map[string]any{
		"projectId": req.ProjectID, "path": req.Path, "line": req.Line, "version": req.Version,
	}
	for _, id := range m.lineNoteProviders() {
		answer, err := m.workers.Request(id, map[string]any{"type": "lineNote", "payload": payload}, LineNoteTimeout)
		if err != nil {
			continue
		}
		obj, ok := answer.(map[string]any)
		if !ok {
			continue
		}
		text, _ := obj["text"].(string)
		text = strings.TrimSpace(strings.ReplaceAll(text, "\n", " "))
		if text == "" {
			continue
		}
		hover, _ := obj["hover"].(string)
		return &LineNote{ExtensionID: id, Text: clip(text, maxLineNoteText), Hover: clip(hover, maxLineNoteHover)}
	}
	return nil
}

func clip(s string, n int) string {
	r := []rune(s)
	if len(r) <= n {
		return s
	}
	return string(r[:n-1]) + "…"
}
