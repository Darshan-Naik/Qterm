package fsx

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	maxSearchResults = 200
	maxPerFile       = 5
	snippetMax       = 240
	searchTimeout    = 10 * time.Second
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

// rgMatch is the part of ripgrep's --json "match" message that is read.
type rgMatch struct {
	Type string `json:"type"`
	Data struct {
		Path       struct{ Text string } `json:"path"`
		Lines      struct{ Text string } `json:"lines"`
		LineNumber int                   `json:"line_number"`
		Submatches []struct {
			Start int `json:"start"`
		} `json:"submatches"`
	} `json:"data"`
}

// searchRipgrep runs a literal search (the box is a text search, not a regex:
// "foo(" must find foo calls). Output is streamed and the process stopped at
// the result cap, so a broad query in a big repo returns at once.
func searchRipgrep(projectPath, query string, opts SearchOptions) []SearchMatch {
	if _, err := exec.LookPath("rg"); err != nil {
		return nil
	}
	args := []string{"--json", "--fixed-strings", "--max-count", strconv.Itoa(maxPerFile)}
	if !opts.CaseSensitive {
		args = append(args, "--ignore-case")
	}
	if opts.WholeWord {
		args = append(args, "--word-regexp")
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
	args = append(args, "--", query)
	ctx, cancel := context.WithTimeout(context.Background(), searchTimeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, "rg", args...)
	cmd.Dir = projectPath
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return nil
	}
	if err := cmd.Start(); err != nil {
		return nil
	}
	hits := make([]SearchMatch, 0, 32)
	sc := bufio.NewScanner(stdout)
	sc.Buffer(make([]byte, 64*1024), 4*1024*1024)
	for sc.Scan() {
		line := sc.Bytes()
		if !bytes.Contains(line, []byte(`"type":"match"`)) {
			continue
		}
		var m rgMatch
		if json.Unmarshal(line, &m) != nil || m.Data.Path.Text == "" || m.Data.LineNumber <= 0 {
			continue
		}
		text := strings.TrimRight(m.Data.Lines.Text, "\r\n")
		col := 1
		if len(m.Data.Submatches) > 0 {
			start := m.Data.Submatches[0].Start
			if start > len(text) {
				start = len(text)
			}
			col = utf8.RuneCountInString(text[:start]) + 1
		}
		hits = append(hits, SearchMatch{
			Path:    strings.TrimPrefix(filepath.ToSlash(filepath.Clean(m.Data.Path.Text)), "./"),
			Line:    m.Data.LineNumber,
			Column:  col,
			Snippet: trimSnippet(text),
		})
		if len(hits) >= maxSearchResults {
			break
		}
	}
	cancel()
	_ = cmd.Wait()
	return hits
}

func searchScan(projectPath, query string, opts SearchOptions) []SearchMatch {
	files := ListFiles(projectPath)
	needle := query
	if !opts.CaseSensitive {
		needle = strings.ToLower(needle)
	}
	var word *regexp.Regexp
	if opts.WholeWord {
		word = wordRegexp(needle, opts.CaseSensitive)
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
			if word != nil {
				loc := word.FindStringIndex(line)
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
