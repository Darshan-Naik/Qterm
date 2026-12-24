package core

import (
	"strconv"
	"strings"
)

// Just enough TOML to change one table of a configuration file and leave the
// rest of it as the user wrote it.

// splitTables cuts a document at its table headers.
func splitTables(src string) []tomlTable {
	var out []tomlTable
	cur := tomlTable{}
	open := "" // the quotes of a multi-line string being read
	depth := 0 // brackets of an array spanning lines
	for _, line := range strings.SplitAfter(src, "\n") {
		if open == "" && depth == 0 {
			if path, ok := parseTableHeader(line); ok {
				if cur.text != "" || cur.path != nil {
					out = append(out, cur)
				}
				cur = tomlTable{path: path}
				cur.text = line
				continue
			}
		}
		open, depth = scanTOMLLine(line, open, depth)
		cur.text += line
	}
	if cur.text != "" || cur.path != nil {
		out = append(out, cur)
	}
	return out
}

// scanTOMLLine tracks what a line leaves open: a multi-line string, or an
// array's brackets.
func scanTOMLLine(line, open string, depth int) (string, int) {
	for i := 0; i < len(line); {
		if open != "" {
			if open == `"""` && line[i] == '\\' {
				i += 2
				continue
			}
			if strings.HasPrefix(line[i:], open) {
				i += len(open)
				open = ""
				continue
			}
			i++
			continue
		}
		switch c := line[i]; c {
		case '#':
			return open, depth
		case '"', '\'':
			if triple := strings.Repeat(string(c), 3); strings.HasPrefix(line[i:], triple) {
				open = triple
				i += 3
				continue
			}
			i = tomlStringEnd(line, i)
			continue
		case '[', '{':
			depth++
		case ']', '}':
			depth = max(depth-1, 0)
		}
		i++
	}
	return open, depth
}

func tomlStringEnd(s string, i int) int {
	quote := s[i]
	for i++; i < len(s); i++ {
		if s[i] == '\\' && quote == '"' {
			i++
			continue
		}
		if s[i] == quote {
			return i + 1
		}
	}
	return len(s)
}

// parseTableHeader reads [a.b."c.d"]. Arrays of tables count as tables, with
// a path no server has.
func parseTableHeader(line string) ([]string, bool) {
	s := strings.TrimSpace(line)
	if !strings.HasPrefix(s, "[") {
		return nil, false
	}
	array := strings.HasPrefix(s, "[[")
	s = strings.TrimLeft(s, "[")
	path := []string{}
	for {
		s = strings.TrimLeft(s, " \t")
		key, rest, ok := cutTOMLKey(s)
		if !ok {
			return nil, false
		}
		path = append(path, key)
		s = strings.TrimLeft(rest, " \t")
		if strings.HasPrefix(s, ".") {
			s = s[1:]
			continue
		}
		if !strings.HasPrefix(s, "]") {
			return nil, false
		}
		if array {
			return append([]string{"[]"}, path...), true
		}
		return path, true
	}
}

func cutTOMLKey(s string) (key, rest string, ok bool) {
	if s == "" {
		return "", "", false
	}
	if s[0] == '"' || s[0] == '\'' {
		end := tomlStringEnd(s, 0)
		key, ok = tomlString(s[:end])
		return key, s[end:], ok
	}
	end := strings.IndexFunc(s, func(r rune) bool {
		return !(r == '-' || r == '_' || (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9'))
	})
	if end < 0 {
		end = len(s)
	}
	return s[:end], s[end:], end > 0
}

// entries are the keys set directly in a table. Comments go with none.
func (t tomlTable) entries() []tomlEntry {
	body := t.text
	if t.path != nil {
		_, body, _ = strings.Cut(body, "\n")
	}
	var out []tomlEntry
	cur, open, depth := "", "", 0
	flush := func() {
		if key, rest, ok := cutDottedKey(strings.TrimLeft(cur, " \t")); ok {
			value := strings.TrimSpace(rest)
			out = append(out, tomlEntry{key: key, value: value, text: strings.TrimRight(cur, "\n") + "\n"})
		}
		cur = ""
	}
	for _, line := range strings.SplitAfter(body, "\n") {
		trimmed := strings.TrimSpace(line)
		if cur == "" && (trimmed == "" || trimmed[0] == '#') {
			continue
		}
		cur += line
		if open, depth = scanTOMLLine(line, open, depth); open == "" && depth == 0 {
			flush()
		}
	}
	return out
}

// notesAfter is the comments below a table's last key, which are about the
// table that follows and outlive this one.
func (t tomlTable) notesAfter() string {
	lines := strings.SplitAfter(t.text, "\n")
	from := len(lines)
	for i := len(lines) - 1; i > 0; i-- {
		trimmed := strings.TrimSpace(lines[i])
		if trimmed != "" && trimmed[0] != '#' {
			break
		}
		if trimmed != "" {
			from = i
		}
	}
	return strings.Join(lines[from:], "")
}

// cutDottedKey splits `a.b = value` into "a.b" and the value.
func cutDottedKey(s string) (key, value string, ok bool) {
	parts := []string{}
	for {
		part, rest, ok := cutTOMLKey(s)
		if !ok {
			return "", "", false
		}
		parts = append(parts, part)
		s = strings.TrimLeft(rest, " \t")
		if strings.HasPrefix(s, ".") {
			s = strings.TrimLeft(s[1:], " \t")
			continue
		}
		if value, ok := strings.CutPrefix(s, "="); ok {
			return strings.Join(parts, "."), value, true
		}
		return "", "", false
	}
}

// tomlString reads a single-line string at the start of s.
func tomlString(s string) (string, bool) {
	s = strings.TrimSpace(s)
	if len(s) < 2 || (s[0] != '"' && s[0] != '\'') {
		return "", false
	}
	lit := s[:tomlStringEnd(s, 0)]
	if len(lit) < 2 || lit[len(lit)-1] != lit[0] {
		return "", false
	}
	if lit[0] == '\'' {
		return lit[1 : len(lit)-1], true
	}
	out, err := strconv.Unquote(lit)
	if err != nil {
		return "", false
	}
	return out, true
}

// tomlStrings reads the strings of an array, past any comments in it.
func tomlStrings(s string) []string {
	var out []string
	for i := 0; i < len(s); {
		switch s[i] {
		case '#':
			nl := strings.IndexByte(s[i:], '\n')
			if nl < 0 {
				return out
			}
			i += nl
		case '"', '\'':
			end := tomlStringEnd(s, i)
			if v, ok := tomlString(s[i:end]); ok {
				out = append(out, v)
			}
			i = end
		default:
			i++
		}
	}
	return out
}

// tomlInlineTable reads { KEY = "value", … } into m.
func tomlInlineTable(s string, m map[string]string) {
	s = strings.TrimSpace(s)
	if !strings.HasPrefix(s, "{") {
		return
	}
	s = s[1:]
	for {
		s = strings.TrimLeft(s, " \t\r\n,")
		key, rest, ok := cutTOMLKey(s)
		if !ok {
			return
		}
		rest = strings.TrimLeft(rest, " \t")
		value, ok := strings.CutPrefix(rest, "=")
		if !ok {
			return
		}
		value = strings.TrimLeft(value, " \t")
		if v, ok := tomlString(value); ok {
			m[key] = v
			s = value[tomlStringEnd(value, 0):]
			continue
		}
		next := strings.IndexByte(value, ',')
		if next < 0 {
			return
		}
		s = value[next:]
	}
}

func tomlHeader(path []string) string {
	keys := make([]string, len(path))
	for i, p := range path {
		if _, rest, ok := cutTOMLKey(p); ok && rest == "" && p[0] != '"' && p[0] != '\'' {
			keys[i] = p
		} else {
			keys[i] = tomlQuote(p)
		}
	}
	return "[" + strings.Join(keys, ".") + "]\n"
}

func tomlQuote(s string) string {
	var b strings.Builder
	b.WriteByte('"')
	for _, r := range s {
		switch {
		case r == '"' || r == '\\':
			b.WriteByte('\\')
			b.WriteRune(r)
		case r == '\n':
			b.WriteString(`\n`)
		case r == '\t':
			b.WriteString(`\t`)
		case r == '\r':
			b.WriteString(`\r`)
		case r < 0x20 || r == 0x7f:
			b.WriteString(`\u` + strconv.FormatInt(0x10000+int64(r), 16)[1:])
		default:
			b.WriteRune(r)
		}
	}
	b.WriteByte('"')
	return b.String()
}
