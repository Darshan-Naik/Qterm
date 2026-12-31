package symbols

import (
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"sync/atomic"

	"qterm/internal/filecache"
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

const (
	maxSymbolFileBytes = 1536 * 1024 // 1.5 MB — skip generated/minified bundles
	maxCachedFiles     = 50_000
	indexConcurrency   = 16
)

type Symbol struct {
	Name string `json:"name"`
	Kind Kind   `json:"kind"`
	Path string `json:"path"`
	Line int    `json:"line"`
	Col  int    `json:"col"`
}

// VersionedSymbols omits Symbols (nil) when the caller's known version matches.
type VersionedSymbols struct {
	Version uint64   `json:"version"`
	Symbols []Symbol `json:"symbols"`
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
		// Match top-level (or exported) variables only so indented locals inside functions stay out of symbol search and outlines.
		{KindConst, regexp.MustCompile(`(?m)^(?:\s*export\s+(?:default\s+)?|)(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=`), 1},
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

type builtProject struct {
	filesVer uint64
	symVer   uint64
	symbols  []Symbol
}

var (
	perFileCache = filecache.New[[]Symbol](maxCachedFiles)
	builtMu      sync.RWMutex
	built        = map[string]builtProject{}
	symVerSeq    atomic.Uint64
)

func patternsFor(path string) []pattern {
	ext := strings.ToLower(filepath.Ext(path))
	switch ext {
	case ".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs":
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
	syms, _ := listWithVersion(projectPath)
	return syms
}

// In reads one file's text, which may not be what is on disk. path says its
// language.
func In(path, text string) []Symbol {
	pats := patternsFor(path)
	if pats == nil || len(text) > maxSymbolFileBytes {
		return []Symbol{}
	}
	return extract(path, text, pats)
}

func ListVersioned(projectPath string, knownVersion uint64) VersionedSymbols {
	syms, ver := listWithVersion(projectPath)
	if knownVersion > 0 && knownVersion == ver {
		return VersionedSymbols{Version: ver, Symbols: nil}
	}
	return VersionedSymbols{Version: ver, Symbols: syms}
}

func listWithVersion(projectPath string) ([]Symbol, uint64) {
	if strings.TrimSpace(projectPath) == "" {
		return []Symbol{}, 0
	}
	files, filesVer := fsx.ListFilesWithVersion(projectPath)

	if filesVer > 0 {
		builtMu.RLock()
		prev, ok := built[projectPath]
		builtMu.RUnlock()
		if ok && prev.filesVer == filesVer {
			return prev.symbols, prev.symVer
		}
	}

	type workItem struct {
		rel  string
		abs  string
		pats []pattern
	}
	items := make([]workItem, 0, len(files))
	for _, rel := range files {
		pats := patternsFor(rel)
		if pats == nil {
			continue
		}
		items = append(items, workItem{
			rel:  rel,
			abs:  filepath.Join(projectPath, filepath.FromSlash(rel)),
			pats: pats,
		})
	}

	perFile := make([][]Symbol, len(items))
	if len(items) > 0 {
		workers := indexConcurrency
		if len(items) < workers {
			workers = len(items)
		}
		var idx atomic.Int64
		var wg sync.WaitGroup
		for w := 0; w < workers; w++ {
			wg.Add(1)
			go func() {
				defer wg.Done()
				for {
					i := int(idx.Add(1) - 1)
					if i >= len(items) {
						return
					}
					it := items[i]
					syms, _, ok := perFileCache.Get(it.abs, func() ([]Symbol, bool) {
						st, err := os.Stat(it.abs)
						if err != nil || st.Size() > maxSymbolFileBytes {
							return nil, false
						}
						buf, err := os.ReadFile(it.abs)
						if err != nil {
							return nil, false
						}
						return extract(it.rel, string(buf), it.pats), true
					})
					if ok {
						perFile[i] = syms
					}
				}
			}()
		}
		wg.Wait()
	}

	total := 0
	for _, s := range perFile {
		total += len(s)
	}
	out := make([]Symbol, 0, total)
	for _, s := range perFile {
		out = append(out, s...)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Name != out[j].Name {
			return strings.ToLower(out[i].Name) < strings.ToLower(out[j].Name)
		}
		return out[i].Path < out[j].Path
	})

	builtMu.Lock()
	prev, had := built[projectPath]
	ver := symVerSeq.Add(1)
	if had && equalSymbols(prev.symbols, out) {
		ver = prev.symVer
		out = prev.symbols
	}
	built[projectPath] = builtProject{
		filesVer: filesVer,
		symVer:   ver,
		symbols:  out,
	}
	builtMu.Unlock()
	return out, ver
}

func equalSymbols(a, b []Symbol) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}

func Invalidate(projectPath string) {
	builtMu.Lock()
	delete(built, projectPath)
	builtMu.Unlock()
}

func extract(rel, content string, pats []pattern) []Symbol {
	// Precompute byte offsets of every line start so offset -> (line, col) is O(log lines).
	lineStarts := make([]int, 1, 64)
	lineStarts[0] = 0
	for i := 0; i < len(content); i++ {
		if content[i] == '\n' {
			lineStarts = append(lineStarts, i+1)
		}
	}

	seen := map[string]struct{}{}
	out := make([]Symbol, 0, 16)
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
			line, col := lineColFor(lineStarts, nameStart)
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

func lineColFor(lineStarts []int, offset int) (int, int) {
	if offset <= 0 {
		return 1, 1
	}
	// Find largest index i where lineStarts[i] <= offset.
	idx := sort.Search(len(lineStarts), func(i int) bool {
		return lineStarts[i] > offset
	}) - 1
	if idx < 0 {
		idx = 0
	}
	return idx + 1, offset - lineStarts[idx] + 1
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
