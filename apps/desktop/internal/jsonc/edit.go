package jsonc

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
)

var errNotObject = errors.New("the file isn't a JSON object")

// member is one `"key": value` of an object, by byte offset.
type member struct {
	key              string
	keyStart         int
	valStart, valEnd int
	comma            int // offset of the comma after it, or -1
}

// Set writes value at path (object keys from the root), creating the objects
// on the way. The source may be empty.
func Set(src []byte, value any, path ...string) ([]byte, error) {
	if len(path) == 0 {
		return nil, errors.New("missing path")
	}
	if skipSpace(src, 0) >= len(src) {
		src = []byte("{}\n")
	}
	root, err := parsed(src)
	if err != nil {
		return nil, err
	}
	unit := indentUnit(src)
	at := root
	for depth, key := range path {
		members, closeAt, err := members(src, at)
		if err != nil {
			return nil, err
		}
		hit := find(members, key)
		rest := path[depth+1:]
		if hit == nil {
			text, err := render(nest(value, rest), unit, depth+1)
			if err != nil {
				return nil, err
			}
			return checked(insert(src, at, closeAt, members, key, text, unit, depth))
		}
		if len(rest) > 0 && src[hit.valStart] == '{' {
			at = hit.valStart
			continue
		}
		text, err := render(nest(value, rest), unit, depth+1)
		if err != nil {
			return nil, err
		}
		return checked(splice(src, hit.valStart, hit.valEnd, text))
	}
	return src, nil
}

// Delete removes the key at path. A path that isn't there changes nothing.
func Delete(src []byte, path ...string) ([]byte, error) {
	if len(path) == 0 {
		return nil, errors.New("missing path")
	}
	if skipSpace(src, 0) >= len(src) {
		return src, nil
	}
	at, err := parsed(src)
	if err != nil {
		return nil, err
	}
	for depth, key := range path {
		list, _, err := members(src, at)
		if err != nil {
			return nil, err
		}
		hit := find(list, key)
		if hit == nil {
			return src, nil
		}
		if depth < len(path)-1 {
			if src[hit.valStart] != '{' {
				return src, nil
			}
			at = hit.valStart
			continue
		}
		return checked(remove(src, at, list, hit))
	}
	return src, nil
}

// parsed checks the source is a valid object and returns where it opens.
func parsed(src []byte) (int, error) {
	var root map[string]any
	if err := Unmarshal(src, &root); err != nil {
		return 0, fmt.Errorf("the file isn't valid JSON: %w", err)
	}
	at := skipSpace(src, 0)
	if at >= len(src) || src[at] != '{' {
		return 0, errNotObject
	}
	return at, nil
}

// checked refuses an edit that would leave the file unreadable.
func checked(out []byte) ([]byte, error) {
	var root map[string]any
	if err := Unmarshal(out, &root); err != nil {
		return nil, fmt.Errorf("couldn't edit the file safely: %w", err)
	}
	return out, nil
}

func find(list []member, key string) *member {
	// A repeated key: readers take the last one.
	for i := len(list) - 1; i >= 0; i-- {
		if list[i].key == key {
			return &list[i]
		}
	}
	return nil
}

// nest wraps value in one object per remaining key.
func nest(value any, keys []string) any {
	for i := len(keys) - 1; i >= 0; i-- {
		value = map[string]any{keys[i]: value}
	}
	return value
}

func render(value any, unit string, depth int) ([]byte, error) {
	var b bytes.Buffer
	enc := json.NewEncoder(&b)
	enc.SetEscapeHTML(false)
	enc.SetIndent(strings.Repeat(unit, depth), unit)
	if err := enc.Encode(value); err != nil {
		return nil, err
	}
	return bytes.TrimRight(b.Bytes(), "\n"), nil
}

func splice(src []byte, from, to int, text []byte) []byte {
	out := make([]byte, 0, len(src)-(to-from)+len(text))
	out = append(out, src[:from]...)
	out = append(out, text...)
	return append(out, src[to:]...)
}

func insert(src []byte, open, closeAt int, list []member, key string, value []byte, unit string, depth int) []byte {
	name, _ := json.Marshal(key)
	entry := "\n" + strings.Repeat(unit, depth+1) + string(name) + ": " + string(value)
	if len(list) == 0 {
		inner := src[open+1 : closeAt]
		tail := "\n" + strings.Repeat(unit, depth)
		if len(bytes.TrimSpace(inner)) == 0 {
			return splice(src, open+1, closeAt, []byte(entry+tail))
		}
		// Only comments inside: they stay above the new entry.
		kept := string(bytes.TrimRight(inner, " \t\r\n"))
		return splice(src, open+1, closeAt, []byte(kept+entry+tail))
	}
	last := list[len(list)-1]
	if last.comma >= 0 {
		return splice(src, last.comma+1, last.comma+1, []byte(entry))
	}
	return splice(src, last.valEnd, last.valEnd, []byte(","+entry))
}

func remove(src []byte, open int, list []member, hit *member) []byte {
	idx := 0
	for i := range list {
		if list[i].keyStart == hit.keyStart {
			idx = i
		}
	}
	switch {
	case idx > 0:
		// From the end of the one before, taking its comma when this was last.
		from := list[idx-1].comma + 1
		if hit.comma < 0 {
			from = list[idx-1].comma
		}
		to := hit.valEnd
		if hit.comma >= 0 {
			to = hit.comma + 1
		}
		return splice(src, from, to, nil)
	case hit.comma >= 0:
		return splice(src, lineStart(src, open+1, hit.keyStart), hit.comma+1, nil)
	default:
		return splice(src, lineStart(src, open+1, hit.keyStart), hit.valEnd, nil)
	}
}

// lineStart backs up over the whitespace before i, no further than floor.
func lineStart(src []byte, floor, i int) int {
	for i > floor && (src[i-1] == ' ' || src[i-1] == '\t' || src[i-1] == '\n' || src[i-1] == '\r') {
		i--
	}
	return i
}

// members lists an object's entries; at is its opening brace.
func members(src []byte, at int) ([]member, int, error) {
	if at >= len(src) || src[at] != '{' {
		return nil, 0, errNotObject
	}
	var out []member
	i := skipSpace(src, at+1)
	for i < len(src) && src[i] != '}' {
		if src[i] != '"' {
			return nil, 0, errNotObject
		}
		m := member{keyStart: i, comma: -1}
		end := stringEnd(src, i)
		if err := json.Unmarshal(src[i:end], &m.key); err != nil {
			return nil, 0, err
		}
		i = skipSpace(src, end)
		if i >= len(src) || src[i] != ':' {
			return nil, 0, errNotObject
		}
		m.valStart = skipSpace(src, i+1)
		m.valEnd = valueEnd(src, m.valStart)
		i = skipSpace(src, m.valEnd)
		if i < len(src) && src[i] == ',' {
			m.comma = i
			i = skipSpace(src, i+1)
		}
		out = append(out, m)
	}
	if i >= len(src) {
		return nil, 0, errNotObject
	}
	return out, i, nil
}

func valueEnd(src []byte, i int) int {
	if i >= len(src) {
		return i
	}
	switch src[i] {
	case '"':
		return stringEnd(src, i)
	case '{', '[':
		depth := 0
		for i < len(src) {
			switch c := src[i]; {
			case c == '"':
				i = stringEnd(src, i)
				continue
			case isComment(src, i):
				i = commentEnd(src, i)
				continue
			case c == '{' || c == '[':
				depth++
			case c == '}' || c == ']':
				depth--
				if depth == 0 {
					return i + 1
				}
			}
			i++
		}
		return i
	}
	for i < len(src) && !strings.ContainsRune(",}] \t\r\n", rune(src[i])) && !isComment(src, i) {
		i++
	}
	return i
}

// indentUnit is the file's own indentation: the space before its first key.
func indentUnit(src []byte) string {
	at := skipSpace(src, 0)
	list, _, err := members(src, at)
	if err != nil || len(list) == 0 {
		return "  "
	}
	start := list[0].keyStart
	from := start
	for from > 0 && (src[from-1] == ' ' || src[from-1] == '\t') {
		from--
	}
	if from == start || from == 0 || src[from-1] != '\n' {
		return "  "
	}
	return string(src[from:start])
}
