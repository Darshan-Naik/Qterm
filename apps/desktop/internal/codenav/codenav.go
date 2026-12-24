// Package codenav answers where code in a JavaScript or TypeScript project
// lives, for the questions a language server leaves open: which component a
// lazy wrapper loads, which files import this one, and where an import leads
// when no server is there to ask. It reads the files themselves, with small
// patterns instead of a parser: an answer it isn't sure of is no answer.
package codenav

import (
	"os"
	"path/filepath"
	"strings"
	"unicode/utf16"
	"unicode/utf8"
)

// maxFileBytes is the largest file read; anything bigger is generated.
const maxFileBytes = 2 * 1024 * 1024

// Target is a place in a file. Lines and columns are one-based and columns
// count UTF-16 units, as the editor does.
type Target struct {
	Path   string `json:"path"`
	Line   int    `json:"line"`
	Column int    `json:"column"`
}

// ReferenceKind says how a reference uses what it points at.
type ReferenceKind string

const (
	KindImport ReferenceKind = "import"
	KindLazy   ReferenceKind = "lazy"
)

// Reference is one place a file is imported.
type Reference struct {
	Path      string        `json:"path"` // project-relative
	Line      int           `json:"line"`
	Column    int           `json:"column"`
	EndColumn int           `json:"endColumn"`
	Kind      ReferenceKind `json:"kind"`
	Snippet
}

// source is a file's text with the offsets its lines start at.
type source struct {
	text  string
	lines []int
}

func newSource(text string) *source {
	s := &source{text: text, lines: []int{0}}
	for i := 0; i < len(text); i++ {
		if text[i] == '\n' {
			s.lines = append(s.lines, i+1)
		}
	}
	return s
}

func readSource(path string) (*source, bool) {
	st, err := os.Stat(path)
	if err != nil || st.IsDir() || st.Size() > maxFileBytes {
		return nil, false
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, false
	}
	return newSource(string(raw)), true
}

// line is the text of a zero-based line, without its line break.
func (s *source) line(n int) string {
	if n < 0 || n >= len(s.lines) {
		return ""
	}
	end := len(s.text)
	if n+1 < len(s.lines) {
		end = s.lines[n+1] - 1
	}
	return strings.TrimSuffix(s.text[s.lines[n]:end], "\r")
}

// offset is where a one-based editor position is in the text, -1 when the
// file has no such line.
func (s *source) offset(line, column int) int {
	if line < 1 || line > len(s.lines) {
		return -1
	}
	return s.lines[line-1] + byteColumn(s.line(line-1), column)
}

// place is the zero-based line an offset is on, and its byte column there.
func (s *source) place(off int) (line, col int) {
	lo, hi := 0, len(s.lines)
	for hi-lo > 1 {
		if mid := (lo + hi) / 2; s.lines[mid] <= off {
			lo = mid
		} else {
			hi = mid
		}
	}
	return lo, off - s.lines[lo]
}

func (s *source) target(path string, off int) *Target {
	line, col := s.place(off)
	return &Target{Path: path, Line: line + 1, Column: utf16Column(s.line(line), col)}
}

// utf16Column is the one-based editor column of a byte offset in a line.
func utf16Column(line string, off int) int {
	col := 1
	for _, r := range line[:min(off, len(line))] {
		col += utf16.RuneLen(r)
	}
	return col
}

// byteColumn is the byte offset of a one-based editor column in a line.
func byteColumn(line string, column int) int {
	col := 1
	for i, r := range line {
		if col >= column {
			return i
		}
		col += utf16.RuneLen(r)
	}
	return len(line)
}

// codeExtensions are the files that import each other, in the order a bare
// import tries them.
var codeExtensions = []string{".tsx", ".ts", ".jsx", ".js", ".mts", ".mjs", ".cts", ".cjs", ".vue", ".svelte"}

// assetExtensions can also be imported without one.
var assetExtensions = []string{".json", ".css", ".scss"}

func isFile(path string) bool {
	st, err := os.Stat(path)
	return err == nil && !st.IsDir()
}

// withoutScriptExt drops a script extension: TypeScript imports a .ts file by
// the .js name it compiles to.
func withoutScriptExt(path string) string {
	switch ext := filepath.Ext(path); ext {
	case ".js", ".mjs", ".cjs", ".jsx":
		return strings.TrimSuffix(path, ext)
	}
	return path
}

// moduleFile is the file an import of base (a path, maybe without its
// extension, maybe a folder) loads, or "".
func moduleFile(base string) string {
	if isFile(base) {
		return base
	}
	stems := []string{base}
	if s := withoutScriptExt(base); s != base {
		stems = append(stems, s)
	}
	for _, stem := range stems {
		for _, exts := range [][]string{codeExtensions, assetExtensions} {
			for _, ext := range exts {
				if isFile(stem + ext) {
					return stem + ext
				}
			}
		}
		for _, ext := range codeExtensions {
			if p := filepath.Join(stem, "index"+ext); isFile(p) {
				return p
			}
		}
	}
	return ""
}

func isRelative(specifier string) bool {
	return specifier == "." || specifier == ".." || strings.HasPrefix(specifier, "./") || strings.HasPrefix(specifier, "../")
}

// bareSpecifier drops a bundler's query ("./a.svg?raw").
func bareSpecifier(specifier string) string {
	if i := strings.IndexAny(specifier, "?#"); i > 0 {
		return specifier[:i]
	}
	return specifier
}

func isWordByte(b byte) bool {
	return b == '_' || b == '$' || b >= utf8.RuneSelf ||
		(b >= '0' && b <= '9') || (b >= 'a' && b <= 'z') || (b >= 'A' && b <= 'Z')
}

// wordAt is the identifier at (or ending at) a byte offset in a line.
func wordAt(line string, off int) string {
	start := min(max(off, 0), len(line))
	if (start == len(line) || !isWordByte(line[start])) && start > 0 {
		start--
	}
	if start >= len(line) || !isWordByte(line[start]) {
		return ""
	}
	end := start
	for start > 0 && isWordByte(line[start-1]) {
		start--
	}
	for end < len(line) && isWordByte(line[end]) {
		end++
	}
	return line[start:end]
}
