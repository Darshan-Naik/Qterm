package fsx

import (
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

const (
	maxFileBytes     = 2 * 1024 * 1024
	defaultMaxFiles  = 50_000
	fileCacheTTL     = 30 * time.Second
	indexSkipWarmTTL = 5 * time.Minute
	// maxResolve bounds one ResolveExisting call (one terminal line's worth).
	maxResolve = 64
)

var indexSkipDirs = map[string]struct{}{
	".git": {}, ".worktree": {}, "node_modules": {}, ".next": {}, ".turbo": {},
	".cache": {}, ".parcel-cache": {}, ".vite": {}, "coverage": {}, "vendor": {},
	"target": {}, "dist": {}, "build": {},
}

type fileCacheEntry struct {
	files   []string
	expires time.Time
	mu      sync.Mutex
}

var (
	fileCacheMu sync.Mutex
	fileCache   = map[string]*fileCacheEntry{}
)

func MarkFileCacheStale(projectPath string) {
	fileCacheMu.Lock()
	defer fileCacheMu.Unlock()
	if e, ok := fileCache[projectPath]; ok {
		e.mu.Lock()
		e.files = nil
		e.expires = time.Time{}
		e.mu.Unlock()
	}
}

func InvalidateFileCache(projectPath string) {
	fileCacheMu.Lock()
	defer fileCacheMu.Unlock()
	delete(fileCache, projectPath)
}

func ReadDir(projectPath, relPath string) []DirEntry {
	abs, ok := AbsInProject(projectPath, relPath)
	if !ok {
		return []DirEntry{}
	}
	entries, err := os.ReadDir(abs)
	if err != nil {
		return []DirEntry{}
	}
	ignored := checkIgnored(projectPath, relPath, entries)
	out := make([]DirEntry, 0, len(entries))
	for _, e := range entries {
		childRel := e.Name()
		if relPath != "" {
			childRel = CleanRel(relPath) + "/" + e.Name()
		}
		kind := KindFile
		switch {
		case e.Type()&os.ModeSymlink != 0:
			kind = KindSymlink
		case e.IsDir():
			kind = KindDir
		}
		out = append(out, DirEntry{
			Name:    e.Name(),
			Path:    childRel,
			Kind:    kind,
			Ignored: ignored[e.Name()],
		})
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Kind != out[j].Kind {
			if out[i].Kind == KindDir {
				return true
			}
			if out[j].Kind == KindDir {
				return false
			}
		}
		return strings.ToLower(out[i].Name) < strings.ToLower(out[j].Name)
	})
	return out
}

func checkIgnored(projectPath, relPath string, entries []os.DirEntry) map[string]bool {
	out := map[string]bool{}
	paths := make([]string, 0, len(entries))
	for _, e := range entries {
		child := e.Name()
		if CleanRel(relPath) != "" {
			child = CleanRel(relPath) + "/" + e.Name()
		}
		paths = append(paths, child)
	}
	if len(paths) == 0 {
		return out
	}
	cmd := exec.Command("git", "-C", projectPath, "check-ignore", "-z", "--stdin")
	cmd.Stdin = strings.NewReader(strings.Join(paths, "\x00") + "\x00")
	raw, err := cmd.Output()
	if err != nil {
		return out
	}
	for _, p := range strings.Split(string(raw), "\x00") {
		if p == "" {
			continue
		}
		base := filepath.Base(p)
		out[base] = true
	}
	return out
}

func ReadFile(projectPath, relPath string) FileRead {
	abs, ok := AbsInProject(projectPath, relPath)
	if !ok {
		return FileRead{Path: relPath, Kind: "error", Error: "Path is outside the project root"}
	}
	return readAbs(relPath, abs)
}

func ReadAbsolute(rawPath string) FileRead {
	abs := ExpandHome(rawPath)
	return readAbs(abs, abs)
}

func readAbs(display, abs string) FileRead {
	st, err := os.Stat(abs)
	if err != nil {
		return FileRead{Path: display, Kind: "error", Error: err.Error()}
	}
	if st.IsDir() {
		return FileRead{Path: display, Kind: "error", Error: "Path is a directory"}
	}
	if st.Size() > maxFileBytes {
		return FileRead{Path: display, Kind: "too-large", Size: st.Size()}
	}
	buf, err := os.ReadFile(abs)
	if err != nil {
		return FileRead{Path: display, Kind: "error", Error: err.Error()}
	}
	if looksBinary(buf) {
		return FileRead{Path: display, Kind: "binary", Size: st.Size()}
	}
	return FileRead{
		Path:    display,
		Kind:    "text",
		Size:    st.Size(),
		MtimeMs: float64(st.ModTime().UnixMilli()),
		Content: string(buf),
	}
}

func looksBinary(buf []byte) bool {
	n := len(buf)
	if n > 8000 {
		n = 8000
	}
	for i := 0; i < n; i++ {
		if buf[i] == 0 {
			return true
		}
	}
	return false
}

func ListFiles(projectPath string) []string {
	fileCacheMu.Lock()
	entry, ok := fileCache[projectPath]
	if !ok {
		entry = &fileCacheEntry{}
		fileCache[projectPath] = entry
	}
	fileCacheMu.Unlock()

	entry.mu.Lock()
	defer entry.mu.Unlock()
	if entry.files != nil && time.Now().Before(entry.expires) {
		return append([]string(nil), entry.files...)
	}
	files := walkProjectFiles(projectPath, defaultMaxFiles)
	entry.files = files
	entry.expires = time.Now().Add(fileCacheTTL)
	return append([]string(nil), files...)
}

func walkProjectFiles(projectPath string, maxFiles int) []string {
	out := make([]string, 0, 256)
	var walk func(rel string)
	walk = func(rel string) {
		if len(out) >= maxFiles {
			return
		}
		abs := projectPath
		if rel != "" {
			abs = filepath.Join(projectPath, filepath.FromSlash(rel))
		}
		entries, err := os.ReadDir(abs)
		if err != nil {
			return
		}
		for _, e := range entries {
			if len(out) >= maxFiles {
				return
			}
			name := e.Name()
			childRel := name
			if rel != "" {
				childRel = rel + "/" + name
			}
			if e.IsDir() {
				if _, skip := indexSkipDirs[name]; skip {
					continue
				}
				walk(childRel)
				continue
			}
			if e.Type()&os.ModeSymlink != 0 {
				continue
			}
			out = append(out, childRel)
		}
	}
	walk("")
	sort.Strings(out)
	_ = indexSkipWarmTTL
	return out
}

// ResolveExisting maps each path (absolute, ~/…, or relative to cwd) to its
// absolute form when it names an existing regular file, or "" when it does
// not. A relative path with no cwd is never resolved: joining it to the app's
// own working directory would match the wrong file.
func ResolveExisting(cwd string, paths []string) []string {
	out := make([]string, len(paths))
	base := ExpandHome(cwd)
	for i, raw := range paths {
		if i >= maxResolve {
			break
		}
		p := ExpandHome(raw)
		if p == "" {
			continue
		}
		if !filepath.IsAbs(p) {
			if base == "" || !filepath.IsAbs(base) {
				continue
			}
			p = filepath.Join(base, p)
		}
		p = filepath.Clean(p)
		st, err := os.Stat(p)
		if err == nil && st.Mode().IsRegular() {
			out[i] = p
		}
	}
	return out
}
