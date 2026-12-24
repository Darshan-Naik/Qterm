package core

import (
	"slices"
	"strings"

	"qterm/internal/jsonc"
)

// TOMLTable is one table to have in a TOML config file.
type TOMLTable struct {
	Path []string
	Body string // its `key = value` lines
	// IfMissing leaves a table that is already there as it is.
	IfMissing bool
}

func (t TOMLTable) text() string {
	return tomlHeader(t.Path) + strings.TrimSpace(t.Body) + "\n"
}

// SetTOMLTables drops the tables drop picks out and makes sure of want, in
// place where one is already there and at the end where not. Everything else
// stays as the user wrote it, and doing it twice changes nothing.
func SetTOMLTables(path string, drop func(path []string) bool, want ...TOMLTable) error {
	return jsonc.EditFile(path, func(src []byte) ([]byte, error) {
		return setTOMLTables(src, drop, want), nil
	})
}

func setTOMLTables(src []byte, drop func(path []string) bool, want []TOMLTable) []byte {
	var out strings.Builder
	placed := make([]bool, len(want))
	for _, t := range splitTables(string(src)) {
		at := slices.IndexFunc(want, func(w TOMLTable) bool { return t.path != nil && slices.Equal(w.Path, t.path) })
		switch {
		case at >= 0 && !placed[at]:
			placed[at] = true
			if !want[at].IfMissing {
				t = want[at].over(t)
			}
			out.WriteString(t.text)
		case at >= 0 || t.path != nil && drop != nil && drop(t.path):
			out.WriteString(t.notesAfter())
		default:
			out.WriteString(t.text)
		}
	}
	text := out.String()
	for i, w := range want {
		if placed[i] {
			continue
		}
		if text = strings.TrimRight(text, "\n"); text != "" {
			text += "\n\n"
		}
		text += w.text()
	}
	return []byte(text)
}

// over puts the wanted lines in place of a table's, keeping the space and the
// comments below it.
func (t TOMLTable) over(old tomlTable) tomlTable {
	body := strings.TrimSuffix(old.text, old.notesAfter())
	kept := strings.TrimRight(body, " \t\r\n")
	if kept == strings.TrimRight(t.text(), "\n") {
		return old
	}
	gap := strings.TrimPrefix(body[len(kept):], "\n")
	return tomlTable{path: old.path, text: t.text() + gap + old.notesAfter()}
}
