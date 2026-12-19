package appext

import (
	"strings"
	"testing"
)

func TestLineNoteAsksTheRunningScript(t *testing.T) {
	m := startScript(t,
		`{"manifestVersion":1,"id":"script","name":"Notes","version":"1","main":"main.mjs","capabilities":["files:read"],"contributes":{"editor":{"lineNotes":true}}}`,
		`export default (q) => q.editor.provideLineNote(({ path, line }) =>
  line === 2 ? null : { text: path + ":" + line + "\nmore", hover: "**hi**" });`)
	note := m.LineNote(LineNoteRequest{ProjectID: "p", Path: "a.go", Line: 3})
	if note == nil || note.Text != "a.go:3 more" || note.Hover != "**hi**" || note.ExtensionID != "script" {
		t.Fatalf("note = %+v", note)
	}
	if none := m.LineNote(LineNoteRequest{ProjectID: "p", Path: "a.go", Line: 2}); none != nil {
		t.Fatalf("null answer gave %+v", none)
	}
	if got := clip(strings.Repeat("x", 300), maxLineNoteText); len([]rune(got)) != maxLineNoteText {
		t.Fatalf("clip len %d", len([]rune(got)))
	}
}
