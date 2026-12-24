package codenav

import (
	"strings"
	"sync"
	"unicode/utf8"
)

// Snippet is a line as a list shows it: without its indent, and cut short.
type Snippet struct {
	Text string `json:"text"`
	// Indent is how many characters were taken off the front, so a caller can
	// place a column of the real line in Text.
	Indent int `json:"indent"`
}

const (
	snippetMax  = 240
	snippetRead = 16
)

func snippetOf(line string) Snippet {
	trimmed := strings.TrimLeft(line, " \t")
	indent := len(line) - len(trimmed)
	trimmed = strings.TrimRight(trimmed, " \t\r")
	if utf8.RuneCountInString(trimmed) > snippetMax {
		trimmed = string([]rune(trimmed)[:snippetMax-1]) + "…"
	}
	return Snippet{Text: trimmed, Indent: indent}
}

// LineRef is a line of a file, one-based.
type LineRef struct {
	Path string `json:"path"`
	Line int    `json:"line"`
}

// Snippets reads the given lines, one answer per ref in the same order. A
// line that can't be read is empty.
func Snippets(refs []LineRef) []Snippet {
	out := make([]Snippet, len(refs))
	byFile := map[string][]int{}
	for i, r := range refs {
		byFile[r.Path] = append(byFile[r.Path], i)
	}
	slots := make(chan struct{}, snippetRead)
	var wg sync.WaitGroup
	for path, indexes := range byFile {
		wg.Add(1)
		slots <- struct{}{}
		go func() {
			defer wg.Done()
			defer func() { <-slots }()
			src, ok := readSource(path)
			if !ok {
				return
			}
			for _, i := range indexes {
				out[i] = snippetOf(src.line(refs[i].Line - 1))
			}
		}()
	}
	wg.Wait()
	return out
}
