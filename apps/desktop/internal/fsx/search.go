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
	"sync"
	"sync/atomic"
	"time"
	"unicode/utf8"
)

const (
	maxSearchResults = 200
	maxPerFile       = 5
	snippetMax       = 240
	searchTimeout    = 10 * time.Second
	scanWorkers      = 16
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
	rg := ripgrepPath(projectPath)
	if rg == "" {
		return nil
	}
	args := []string{
		"--json",
		"--fixed-strings",
		"--no-messages",
		"--max-count", strconv.Itoa(maxPerFile),
		"--max-filesize", "2M",
		"--glob", "!.git",
		"--glob", "!.worktree",
		"--glob", "!node_modules",
	}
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
	args = append(args, "--", query, ".")
	ctx, cancel := context.WithTimeout(context.Background(), searchTimeout)
	defer cancel()
	hits := make([]SearchMatch, 0, 32)
	ok := streamRipgrep(ctx, rg, projectPath, args, func(m rgMatch) bool {
		text := m.text()
		col := 1
		if len(m.Data.Submatches) > 0 {
			start := min(m.Data.Submatches[0].Start, len(text))
			col = utf8.RuneCountInString(text[:start]) + 1
		}
		hits = append(hits, SearchMatch{
			Path:    m.path(),
			Line:    m.Data.LineNumber,
			Column:  col,
			Snippet: trimSnippet(text),
		})
		return len(hits) < maxSearchResults
	})
	if !ok {
		return nil
	}
	return hits
}

func (m rgMatch) path() string {
	return strings.TrimPrefix(filepath.ToSlash(filepath.Clean(m.Data.Path.Text)), "./")
}

func (m rgMatch) text() string { return strings.TrimRight(m.Data.Lines.Text, "\r\n") }

// streamRipgrep runs rg --json in dir and hands over each match as it is
// found, stopping rg as soon as onMatch says it has enough. False when rg
// could not run.
func streamRipgrep(ctx context.Context, rg, dir string, args []string, onMatch func(rgMatch) bool) bool {
	ctx, stop := context.WithCancel(ctx)
	defer stop()
	cmd := exec.CommandContext(ctx, rg, args...)
	cmd.Dir = dir
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return false
	}
	if err := cmd.Start(); err != nil {
		return false
	}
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
		if !onMatch(m) {
			break
		}
	}
	stop()
	_ = cmd.Wait()
	return true
}

func searchScan(projectPath, query string, opts SearchOptions) []SearchMatch {
	allFiles := ListFiles(projectPath)
	inc := compileGlobs(opts.Include)
	exc := compileGlobs(opts.Exclude)
	files := make([]string, 0, len(allFiles))
	for _, rel := range allFiles {
		if passesCompiledGlobs(rel, inc, exc) {
			files = append(files, rel)
		}
	}
	if len(files) == 0 {
		return []SearchMatch{}
	}
	needle := query
	if !opts.CaseSensitive {
		needle = strings.ToLower(needle)
	}
	var word *regexp.Regexp
	if opts.WholeWord {
		word = wordRegexp(needle, opts.CaseSensitive)
	}

	workers := scanWorkers
	if len(files) < workers {
		workers = len(files)
	}
	jobs := make(chan string, workers*2)
	var (
		mu    sync.Mutex
		count atomic.Int32
		hits  = make([]SearchMatch, 0, 32)
		wg    sync.WaitGroup
	)
	for i := 0; i < workers; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for rel := range jobs {
				if int(count.Load()) >= maxSearchResults {
					continue
				}
				found := scanFile(projectPath, rel, needle, opts.CaseSensitive, word)
				if len(found) == 0 {
					continue
				}
				mu.Lock()
				remaining := maxSearchResults - len(hits)
				if remaining > 0 {
					if len(found) > remaining {
						found = found[:remaining]
					}
					hits = append(hits, found...)
					count.Store(int32(len(hits)))
				}
				mu.Unlock()
			}
		}()
	}
	for _, rel := range files {
		if int(count.Load()) >= maxSearchResults {
			break
		}
		jobs <- rel
	}
	close(jobs)
	wg.Wait()
	return hits
}

func scanFile(projectPath, rel, needle string, caseSensitive bool, word *regexp.Regexp) []SearchMatch {
	abs := filepath.Join(projectPath, filepath.FromSlash(rel))
	st, err := os.Stat(abs)
	if err != nil || st.Size() > maxFileBytes {
		return nil
	}
	buf, err := os.ReadFile(abs)
	if err != nil || looksBinary(buf) {
		return nil
	}
	var out []SearchMatch
	for i, line := range strings.Split(string(buf), "\n") {
		idx := -1
		src := line
		if word != nil {
			if loc := word.FindStringIndex(line); loc != nil {
				idx = loc[0]
			}
		} else {
			if !caseSensitive {
				src = strings.ToLower(line)
			}
			idx = strings.Index(src, needle)
		}
		if idx < 0 {
			continue
		}
		out = append(out, SearchMatch{
			Path:    rel,
			Line:    i + 1,
			Column:  utf8.RuneCountInString(src[:idx]) + 1,
			Snippet: trimSnippet(line),
		})
		if len(out) >= maxPerFile {
			break
		}
	}
	return out
}

func wordRegexp(needle string, caseSensitive bool) *regexp.Regexp {
	pat := `\b` + regexp.QuoteMeta(needle) + `\b`
	if caseSensitive {
		return regexp.MustCompile(pat)
	}
	return regexp.MustCompile(`(?i)` + pat)
}

type compiledGlob struct {
	re       *regexp.Regexp
	baseOnly bool
}

func compileGlobs(patterns []string) []compiledGlob {
	if len(patterns) == 0 {
		return nil
	}
	out := make([]compiledGlob, 0, len(patterns))
	for _, raw := range patterns {
		p := strings.TrimSpace(raw)
		if p == "" {
			continue
		}
		re, err := globToRegexp(p)
		if err != nil {
			continue
		}
		out = append(out, compiledGlob{
			re:       re,
			baseOnly: !strings.Contains(p, "/"),
		})
	}
	return out
}

func passesCompiledGlobs(rel string, include, exclude []compiledGlob) bool {
	if len(include) > 0 {
		ok := false
		for _, g := range include {
			if g.match(rel) {
				ok = true
				break
			}
		}
		if !ok {
			return false
		}
	}
	for _, g := range exclude {
		if g.match(rel) {
			return false
		}
	}
	return true
}

func (g compiledGlob) match(rel string) bool {
	if g.re.MatchString(rel) {
		return true
	}
	if g.baseOnly {
		return g.re.MatchString(filepath.Base(rel))
	}
	return false
}

func passesGlobs(rel string, include, exclude []string) bool {
	return passesCompiledGlobs(rel, compileGlobs(include), compileGlobs(exclude))
}

func matchGlob(rel, pattern string) bool {
	pattern = strings.TrimSpace(pattern)
	if pattern == "" {
		return false
	}
	re, err := globToRegexp(pattern)
	if err != nil {
		return false
	}
	if re.MatchString(rel) {
		return true
	}
	if !strings.Contains(pattern, "/") {
		return re.MatchString(filepath.Base(rel))
	}
	return false
}

func globToRegexp(pattern string) (*regexp.Regexp, error) {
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
		case '.', '+', '^', '$', '(', ')', '|', '{', '}', '[', ']', '\\':
			b.WriteByte('\\')
			b.WriteByte(ch)
		default:
			b.WriteByte(ch)
		}
	}
	b.WriteByte('$')
	return regexp.Compile(b.String())
}

func trimSnippet(line string) string {
	s := strings.TrimSpace(line)
	if len(s) > snippetMax {
		cut := snippetMax - 1
		for cut > 0 && !utf8.RuneStart(s[cut]) {
			cut--
		}
		return s[:cut] + "…"
	}
	return s
}
