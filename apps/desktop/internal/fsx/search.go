package fsx

import (
	"bufio"
	"bytes"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"unicode/utf8"
)

const (
	maxSearchResults = 200
	maxPerFile       = 5
	snippetMax       = 240
)

func Search(projectPath, query string, opts SearchOptions) []SearchMatch {
	q := strings.TrimSpace(query)
	if utf8.RuneCountInString(q) < 2 {
		return []SearchMatch{}
	}
	if hits := searchRipgrep(projectPath, q, opts); hits != nil {
		return hits
	}
	return searchScan(projectPath, q, opts)
}

func searchRipgrep(projectPath, query string, opts SearchOptions) []SearchMatch {
	args := []string{"--json", "--max-count", strconv.Itoa(maxPerFile), "-m", strconv.Itoa(maxSearchResults)}
	if !opts.CaseSensitive {
		args = append(args, "-i")
	}
	if opts.WholeWord {
		args = append(args, "-w")
	}
	for _, g := range opts.Include {
		if g = strings.TrimSpace(g); g != "" {
			args = append(args, "-g", g)
		}
	}
	for _, g := range opts.Exclude {
		if g = strings.TrimSpace(g); g != "" {
			args = append(args, "-g", "!"+g)
		}
	}
	args = append(args, "--", query, ".")
	cmd := exec.Command("rg", args...)
	cmd.Dir = projectPath
	out, err := cmd.Output()
	if err != nil {
		// rg exits 1 when no matches; still parse stdout.
		if len(out) == 0 {
			if _, lookErr := exec.LookPath("rg"); lookErr != nil {
				return nil
			}
			return []SearchMatch{}
		}
	}
	hits := make([]SearchMatch, 0, 32)
	sc := bufio.NewScanner(bytes.NewReader(out))
	for sc.Scan() {
		line := sc.Bytes()
		if !bytes.Contains(line, []byte(`"type":"match"`)) {
			continue
		}
		path := jsonString(line, "path", "text")
		text := jsonString(line, "lines", "text")
		lineNo := jsonInt(line, "line_number")
		col := 1
		if i := bytes.Index(line, []byte(`"start"`)); i >= 0 {
			col = jsonInt(line[i:], "start") + 1
		}
		if path == "" || lineNo <= 0 {
			continue
		}
		hits = append(hits, SearchMatch{
			Path:    filepath.ToSlash(path),
			Line:    lineNo,
			Column:  col,
			Snippet: trimSnippet(strings.TrimRight(text, "\n")),
		})
		if len(hits) >= maxSearchResults {
			break
		}
	}
	return hits
}

func searchScan(projectPath, query string, opts SearchOptions) []SearchMatch {
	files := ListFiles(projectPath)
	needle := query
	if !opts.CaseSensitive {
		needle = strings.ToLower(needle)
	}
	hits := make([]SearchMatch, 0, 32)
	for _, rel := range files {
		if !passesGlobs(rel, opts.Include, opts.Exclude) {
			continue
		}
		abs := filepath.Join(projectPath, filepath.FromSlash(rel))
		st, err := os.Stat(abs)
		if err != nil || st.Size() > maxFileBytes {
			continue
		}
		buf, err := os.ReadFile(abs)
		if err != nil || looksBinary(buf) {
			continue
		}
		perFile := 0
		for i, line := range strings.Split(string(buf), "\n") {
			hay := line
			if !opts.CaseSensitive {
				hay = strings.ToLower(hay)
			}
			idx := -1
			if opts.WholeWord {
				re := wordRegexp(needle, opts.CaseSensitive)
				loc := re.FindStringIndex(line)
				if loc != nil {
					idx = loc[0]
				}
			} else {
				idx = strings.Index(hay, needle)
			}
			if idx < 0 {
				continue
			}
			hits = append(hits, SearchMatch{
				Path:    rel,
				Line:    i + 1,
				Column:  utf8.RuneCountInString(line[:idx]) + 1,
				Snippet: trimSnippet(line),
			})
			perFile++
			if perFile >= maxPerFile || len(hits) >= maxSearchResults {
				break
			}
		}
		if len(hits) >= maxSearchResults {
			break
		}
	}
	return hits
}

func wordRegexp(needle string, caseSensitive bool) *regexp.Regexp {
	pat := `\b` + regexp.QuoteMeta(needle) + `\b`
	if caseSensitive {
		return regexp.MustCompile(pat)
	}
	return regexp.MustCompile(`(?i)` + pat)
}

func passesGlobs(rel string, include, exclude []string) bool {
	if len(include) > 0 {
		ok := false
		for _, g := range include {
			if matchGlob(rel, g) {
				ok = true
				break
			}
		}
		if !ok {
			return false
		}
	}
	for _, g := range exclude {
		if matchGlob(rel, g) {
			return false
		}
	}
	return true
}

func matchGlob(rel, pattern string) bool {
	pattern = strings.TrimSpace(pattern)
	if pattern == "" {
		return false
	}
	re := globToRegexp(pattern)
	if re.MatchString(rel) {
		return true
	}
	if !strings.Contains(pattern, "/") {
		return re.MatchString(filepath.Base(rel))
	}
	return false
}

func globToRegexp(pattern string) *regexp.Regexp {
	var b strings.Builder
	b.WriteByte('^')
	for i := 0; i < len(pattern); i++ {
		ch := pattern[i]
		switch ch {
		case '*':
			if i+1 < len(pattern) && pattern[i+1] == '*' {
				b.WriteString(".*")
				i++
				if i+1 < len(pattern) && pattern[i+1] == '/' {
					i++
				}
			} else {
				b.WriteString("[^/]*")
			}
		case '?':
			b.WriteString("[^/]")
		case '.', '+', '^', '$', '(', ')', '|', '{', '}':
			b.WriteByte('\\')
			b.WriteByte(ch)
		default:
			b.WriteByte(ch)
		}
	}
	b.WriteByte('$')
	return regexp.MustCompile(b.String())
}

func trimSnippet(line string) string {
	s := strings.TrimSpace(line)
	if len(s) > snippetMax {
		return s[:snippetMax-1] + "…"
	}
	return s
}

func jsonString(line []byte, keys ...string) string {
	cur := line
	for _, key := range keys {
		needle := []byte(`"` + key + `":`)
		i := bytes.Index(cur, needle)
		if i < 0 {
			return ""
		}
		cur = cur[i+len(needle):]
		cur = bytes.TrimLeft(cur, " \t")
		if len(cur) == 0 {
			return ""
		}
		if cur[0] == '{' {
			continue
		}
		if cur[0] != '"' {
			return ""
		}
		cur = cur[1:]
		j := bytes.IndexByte(cur, '"')
		if j < 0 {
			return ""
		}
		return string(cur[:j])
	}
	return ""
}

func jsonInt(line []byte, key string) int {
	needle := []byte(`"` + key + `":`)
	i := bytes.Index(line, needle)
	if i < 0 {
		return 0
	}
	rest := bytes.TrimLeft(line[i+len(needle):], " \t")
	n := 0
	for len(rest) > 0 && rest[0] >= '0' && rest[0] <= '9' {
		n = n*10 + int(rest[0]-'0')
		rest = rest[1:]
	}
	return n
}
