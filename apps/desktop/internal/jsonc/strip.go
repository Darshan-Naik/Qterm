// Package jsonc reads and edits JSON files people write by hand: comments and
// trailing commas are accepted, and an edit touches only the value it changes,
// so the rest of the file keeps its comments, order and spacing.
package jsonc

import (
	"encoding/json"
	"strings"
)

// Strip turns JSON with comments and trailing commas into plain JSON.
func Strip(src []byte) []byte {
	out := make([]byte, 0, len(src))
	for i := 0; i < len(src); {
		switch c := src[i]; {
		case c == '"':
			end := stringEnd(src, i)
			out = append(out, src[i:end]...)
			i = end
		case isComment(src, i):
			i = commentEnd(src, i)
		case c == ',':
			next := skipSpace(src, i+1)
			if next < len(src) && (src[next] == '}' || src[next] == ']') {
				i++
				continue
			}
			out = append(out, c)
			i++
		default:
			out = append(out, c)
			i++
		}
	}
	return out
}

// Unmarshal decodes JSON with comments into v. An empty file leaves v alone.
func Unmarshal(src []byte, v any) error {
	plain := Strip(src)
	if strings.TrimSpace(string(plain)) == "" {
		return nil
	}
	return json.Unmarshal(plain, v)
}

func isComment(src []byte, i int) bool {
	return src[i] == '/' && i+1 < len(src) && (src[i+1] == '/' || src[i+1] == '*')
}

func commentEnd(src []byte, i int) int {
	if src[i+1] == '/' {
		for i < len(src) && src[i] != '\n' {
			i++
		}
		return i
	}
	for i += 2; i+1 < len(src); i++ {
		if src[i] == '*' && src[i+1] == '/' {
			return i + 2
		}
	}
	return len(src)
}

// stringEnd is the index after the string literal that starts at i.
func stringEnd(src []byte, i int) int {
	for i++; i < len(src); i++ {
		switch src[i] {
		case '\\':
			i++
		case '"':
			return i + 1
		}
	}
	return len(src)
}

// skipSpace is the next index holding neither whitespace nor a comment.
func skipSpace(src []byte, i int) int {
	for i < len(src) {
		switch c := src[i]; {
		case c == ' ' || c == '\t' || c == '\n' || c == '\r':
			i++
		case isComment(src, i):
			i = commentEnd(src, i)
		default:
			return i
		}
	}
	return i
}
