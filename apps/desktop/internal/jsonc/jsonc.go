// Package jsonc reads JSON as editors write their own config: with comments
// and trailing commas.
package jsonc

import "encoding/json"

// Unmarshal is json.Unmarshal for such a file.
func Unmarshal(data []byte, v any) error { return json.Unmarshal(Strip(data), v) }

// Strip removes // and /* */ comments and trailing commas, leaving strings
// alone.
func Strip(data []byte) []byte {
	out := make([]byte, 0, len(data))
	// The last comma written with only space after it so far, -1 when none.
	comma := -1
	for i := 0; i < len(data); i++ {
		ch := data[i]
		switch {
		case ch == '"':
			start := i
			for i++; i < len(data) && data[i] != '"'; i++ {
				if data[i] == '\\' {
					i++
				}
			}
			out = append(out, data[start:min(i+1, len(data))]...)
			comma = -1
		case ch == '/' && i+1 < len(data) && data[i+1] == '/':
			for i < len(data) && data[i] != '\n' {
				i++
			}
			i-- // the newline is written on the next turn
		case ch == '/' && i+1 < len(data) && data[i+1] == '*':
			for i += 2; i+1 < len(data) && (data[i] != '*' || data[i+1] != '/'); i++ {
			}
			i++
		case ch == ' ' || ch == '\t' || ch == '\n' || ch == '\r':
			out = append(out, ch)
		default:
			if (ch == '}' || ch == ']') && comma >= 0 {
				out = append(out[:comma], out[comma+1:]...)
			}
			comma = -1
			if ch == ',' {
				comma = len(out)
			}
			out = append(out, ch)
		}
	}
	return out
}
