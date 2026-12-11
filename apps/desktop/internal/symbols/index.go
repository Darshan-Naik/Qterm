package symbols

import (
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"

	"qterm/internal/fsx"
)

type Kind string

const (
	KindFunction  Kind = "function"
	KindClass     Kind = "class"
	KindInterface Kind = "interface"
	KindType      Kind = "type"
	KindEnum      Kind = "enum"
	KindConst     Kind = "const"
	KindMethod    Kind = "method"
)

type Symbol struct {
	Name string `json:"name"`
	Kind Kind   `json:"kind"`
	Path string `json:"path"`
	Line int    `json:"line"`
	Col  int    `json:"col"`
}

type pattern struct {
	kind  Kind
	re    *regexp.Regexp
	group int
}

var (
	tsPatterns = []pattern{
		{KindFunction, regexp.MustCompile(`(?m)^\s*(?:export\s+(?:default\s+)?)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)`), 1},
		{KindClass, regexp.MustCompile(`(?m)^\s*(?:export\s+(?:default\s+)?)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)`), 1},
		{KindInterface, regexp.MustCompile(`(?m)^\s*(?:export\s+)?interface\s+([A-Za-z_$][\w$]*)`), 1},
		{KindType, regexp.MustCompile(`(?m)^\s*(?:export\s+)?type\s+([A-Za-z_$][\w$]*)\s*=`), 1},
		{KindEnum, regexp.MustCompile(`(?m)^\s*(?:export\s+)?(?:const\s+)?enum\s+([A-Za-z_$][\w$]*)`), 1},
		{KindConst, regexp.MustCompile(`(?m)^\s*(?:export\s+(?:default\s+)?)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=`), 1},
	}
	pyPatterns = []pattern{
		{KindFunction, regexp.MustCompile(`(?m)^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)`), 1},
		{KindClass, regexp.MustCompile(`(?m)^\s*class\s+([A-Za-z_]\w*)`), 1},
	}
	goPatterns = []pattern{
		{KindFunction, regexp.MustCompile(`(?m)^func\s+(?:\([^)]*\)\s+)?([A-Za-z_]\w*)`), 1},
		{KindType, regexp.MustCompile(`(?m)^type\s+([A-Za-z_]\w*)\s+(?:struct|interface|=)`), 1},
	}
	rsPatterns = []pattern{
		{KindFunction, regexp.MustCompile(`(?m)^\s*(?:pub\s+)?fn\s+([A-Za-z_]\w*)`), 1},
		{KindClass, regexp.MustCompile(`(?m)^\s*(?:pub\s+)?struct\s+([A-Za-z_]\w*)`), 1},
		{KindEnum, regexp.MustCompile(`(?m)^\s*(?:pub\s+)?enum\s+([A-Za-z_]\w*)`), 1},
		{KindInterface, regexp.MustCompile(`(?m)^\s*(?:pub\s+)?trait\s+([A-Za-z_]\w*)`), 1},
	}
)

type fileCache struct {
	mtime time.Time
	syms  []Symbol
}

var (
	cacheMu sync.Mutex
	cache   = map[string]map[string]fileCache{} // project → rel → entry
)

func patternsFor(path string) []pattern {
	ext := strings.ToLower(filepath.Ext(path))
	switch ext {
	case ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs":
		return tsPatterns
	case ".py":
		return pyPatterns
	case ".go":
		return goPatterns
	case ".rs":
		return rsPatterns
	default:
		return nil
	}
}

func List(projectPath string) []Symbol {
	files := fsx.ListFiles(projectPath)
	out := make([]Symbol, 0, 256)

	cacheMu.Lock()
	proj := cache[projectPath]
	if proj == nil {
		proj = map[string]fileCache{}
		cache[projectPath] = proj
	}
	cacheMu.Unlock()

	for _, rel := range files {
		pats := patternsFor(rel)
		if pats == nil {
			continue
		}
		abs := filepath.Join(projectPath, filepath.FromSlash(rel))
		st, err := os.Stat(abs)
		if err != nil {
			continue
		}
		cacheMu.Lock()
		cached, ok := proj[rel]
		cacheMu.Unlock()
		if ok && cached.mtime.Equal(st.ModTime()) {
			out = append(out, cached.syms...)
			continue
		}
		buf, err := os.ReadFile(abs)
		if err != nil {
			continue
		}
		syms := extract(rel, string(buf), pats)
		cacheMu.Lock()
		proj[rel] = fileCache{mtime: st.ModTime(), syms: syms}
		cacheMu.Unlock()
		out = append(out, syms...)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Name != out[j].Name {
			return strings.ToLower(out[i].Name) < strings.ToLower(out[j].Name)
		}
		return out[i].Path < out[j].Path
	})
	return out
}

func Invalidate(projectPath string) {
	cacheMu.Lock()
	defer cacheMu.Unlock()
	delete(cache, projectPath)
}

func extract(rel, content string, pats []pattern) []Symbol {
	seen := map[string]struct{}{}
	out := make([]Symbol, 0, 16)
	lines := strings.Split(content, "\n")
	for _, pat := range pats {
		for _, m := range pat.re.FindAllStringSubmatchIndex(content, -1) {
			if len(m) < (pat.group+1)*2 {
				continue
			}
			nameStart := m[pat.group*2]
			nameEnd := m[pat.group*2+1]
			if nameStart < 0 || nameEnd < 0 {
				continue
			}
			name := content[nameStart:nameEnd]
			line, col := offsetToLineCol(content, nameStart, lines)
			key := name + "\x00" + rel + "\x00" + itoa(line)
			if _, ok := seen[key]; ok {
				continue
			}
			seen[key] = struct{}{}
			out = append(out, Symbol{Name: name, Kind: pat.kind, Path: rel, Line: line, Col: col})
		}
	}
	return out
}

func offsetToLineCol(content string, offset int, lines []string) (int, int) {
	if offset < 0 {
		return 1, 1
	}
	if offset > len(content) {
		offset = len(content)
	}
	before := content[:offset]
	line := strings.Count(before, "\n") + 1
	last := strings.LastIndexByte(before, '\n')
	col := offset + 1
	if last >= 0 {
		col = offset - last
	}
	_ = lines
	return line, col
}

func itoa(n int) string {
	if n == 0 {
		return "0"
	}
	var b [16]byte
	i := len(b)
	for n > 0 {
		i--
		b[i] = byte('0' + n%10)
		n /= 10
	}
	return string(b[i:])
}
