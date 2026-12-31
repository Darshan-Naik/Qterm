package codenav

import (
	"strings"
	"unicode/utf8"
)

// Snippet is a line as a list shows it: without its indent, and cut short.
type Snippet struct {
	Text string `json:"text"`
	// Indent is how many characters were taken off the front, so a caller can
	// place a column of the real line in Text.
	Indent int `json:"indent"`
}

const snippetMax = 240

func snippetOf(line string) Snippet {
	trimmed := strings.TrimLeft(line, " \t")
	indent := len(line) - len(trimmed)
	trimmed = strings.TrimRight(trimmed, " \t\r")
	if utf8.RuneCountInString(trimmed) > snippetMax {
		trimmed = string([]rune(trimmed)[:snippetMax-1]) + "…"
	}
	return Snippet{Text: trimmed, Indent: indent}
}
