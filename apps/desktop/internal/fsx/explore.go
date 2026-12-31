package fsx

import (
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"qterm/internal/projectscripts"
)

const (
	maxFileBytes       = 2 * 1024 * 1024
	defaultMaxFiles    = 50_000
	fileCacheTTL       = 30 * time.Second
	watchedFileTTL     = 5 * time.Minute
	watchDebounceDelay = 400 * time.Millisecond
	rewalkDelay        = 2 * time.Second
	keepWarmWindow     = 10 * time.Minute
	walkConcurrency    = 32
	// maxResolve bounds one ResolveExisting call (one terminal line's worth).
	maxResolve = 64
	// Folders watched at once; past it the one asked for longest ago is let go.
	maxWatchedFolders = 32
)

// indexSkipDirs hold tool output in any project. Names like build and dist are
// not here: some projects keep source in them, and where they are output the
// project's .gitignore says so. projectscripts.SkipDirs adds the ones a kind
// of project always generates.
var indexSkipDirs = map[string]struct{}{
	".git": {}, ".worktree": {}, "node_modules": {}, ".next": {}, ".turbo": {},
	".cache": {}, ".parcel-cache": {}, ".vite": {}, "coverage": {},
}

type projectWatcher interface {
	Close()
}

type fileCacheEntry struct {
	mu       sync.Mutex
	files    []string
	expires  time.Time
	version  uint64 // bumps on every invalidation / completed fresh walk
	fileVer  uint64 // version tag of `files`
	usedAt   time.Time
	askedAt  time.Time // last asked for in any way, for evicting its watcher
	watcher  projectWatcher
	debounce *time.Timer
	rewalk   *time.Timer
	pending  chan struct{}
	closed   bool
}

var (
	fileCacheMu sync.Mutex
	fileCache   = map[string]*fileCacheEntry{}
)

func (e *fileCacheEntry) invalidateLocked() {
	e.files = nil
	e.expires = time.Time{}
	e.version++
}

func (e *fileCacheEntry) stopTimersLocked() {
	if e.debounce != nil {
		e.debounce.Stop()
		e.debounce = nil
	}
	if e.rewalk != nil {
		e.rewalk.Stop()
		e.rewalk = nil
	}
}

// skipDirsFor is the shared skip list plus the build-output folders of the
// project's own kind (Go's bin, Gradle's .gradle).
func skipDirsFor(projectPath string) map[string]struct{} {
	extra := projectscripts.SkipDirs(projectPath)
	if len(extra) == 0 {
		return indexSkipDirs
	}
	out := make(map[string]struct{}, len(indexSkipDirs)+len(extra))
	for k := range indexSkipDirs {
		out[k] = struct{}{}
	}
	for _, k := range extra {
		out[k] = struct{}{}
	}
	return out
}

func hasSkippedSegment(skip map[string]struct{}, relPath string) bool {
	if relPath == "" {
		return false
	}
	for _, seg := range strings.Split(relPath, "/") {
		if _, ok := skip[seg]; ok {
			return true
		}
	}
	return false
}

// MarkFileCacheStale marks a project's cached file list stale while keeping
// its filesystem watcher attached.
func MarkFileCacheStale(projectPath string) {
	fileCacheMu.Lock()
	e := fileCache[projectPath]
	fileCacheMu.Unlock()
	if e == nil {
		return
	}
	e.mu.Lock()
	e.invalidateLocked()
	e.mu.Unlock()
}

// InvalidateFileCache drops a project's cache entry and closes its watcher.
func InvalidateFileCache(projectPath string) {
	clearCommonDirCache(projectPath)
	fileCacheMu.Lock()
	e, ok := fileCache[projectPath]
	if ok {
		delete(fileCache, projectPath)
	}
	fileCacheMu.Unlock()
	if !ok {
		return
	}
	e.mu.Lock()
	e.closed = true
	e.stopTimersLocked()
	w := e.watcher
	e.watcher = nil
	e.mu.Unlock()
	if w != nil {
		w.Close()
	}
}

// CloseWatchers stops every active project filesystem watcher (called on shutdown).
func CloseWatchers() {
	fileCacheMu.Lock()
	entries := make([]*fileCacheEntry, 0, len(fileCache))
	for k, e := range fileCache {
		entries = append(entries, e)
		delete(fileCache, k)
	}
	fileCacheMu.Unlock()
	for _, e := range entries {
		e.mu.Lock()
		e.closed = true
		e.stopTimersLocked()
		w := e.watcher
		e.watcher = nil
		e.mu.Unlock()
		if w != nil {
			w.Close()
		}
	}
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
	frames := loadIgnoreChain(projectPath, relPath)
	cleanRel := CleanRel(relPath)
	out := make([]DirEntry, 0, len(entries))
	for _, e := range entries {
		childRel := e.Name()
		if cleanRel != "" {
			childRel = cleanRel + "/" + e.Name()
		}
		kind := KindFile
		isDir := e.IsDir()
		switch {
		case e.Type()&os.ModeSymlink != 0:
			kind = KindSymlink
		case isDir:
			kind = KindDir
		}
		out = append(out, DirEntry{
			Name:    e.Name(),
			Path:    childRel,
			Kind:    kind,
			Ignored: isIgnored(frames, childRel, isDir),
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
	failed := func(err error) FileRead {
		return FileRead{Path: display, Kind: "error", Error: err.Error(), Missing: isMissing(err)}
	}
	st, err := os.Stat(abs)
	if err != nil {
		return failed(err)
	}
	if st.IsDir() {
		return FileRead{Path: display, Kind: "error", Error: "Path is a directory"}
	}
	if st.Size() > maxFileBytes {
		return FileRead{Path: display, Kind: "too-large", Size: st.Size(), Version: largeVersion(st)}
	}
	buf, err := os.ReadFile(abs)
	if err != nil {
		return failed(err)
	}
	read := FileRead{Path: display, Kind: "binary", Size: st.Size(), Version: VersionOf(buf)}
	if looksBinary(buf) {
		return read
	}
	read.Kind = "text"
	read.MtimeMs = float64(st.ModTime().UnixMilli())
	read.Content = string(buf)
	return read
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

func getOrCreateEntry(projectPath string) *fileCacheEntry {
	fileCacheMu.Lock()
	entry, ok := fileCache[projectPath]
	if !ok {
		entry = &fileCacheEntry{version: 1}
		fileCache[projectPath] = entry
	}
	entry.askedAt = time.Now()
	stale := ""
	if len(fileCache) > maxWatchedFolders {
		stale = leastRecentlyAskedLocked()
	}
	fileCacheMu.Unlock()
	if stale != "" {
		InvalidateFileCache(stale)
	}

	entry.mu.Lock()
	if entry.watcher == nil && !entry.closed {
		skip := skipDirsFor(projectPath)
		entry.watcher = startProjectWatcher(projectPath, func(relPath string) {
			if isGitState(relPath) {
				notifyChanged(projectPath)
				return
			}
			if hasSkippedSegment(skip, relPath) {
				return
			}
			onProjectFSEvent(projectPath, entry)
		})
	}
	entry.mu.Unlock()
	return entry
}

// leastRecentlyAskedLocked runs with fileCacheMu held, which guards askedAt.
func leastRecentlyAskedLocked() string {
	oldest, at := "", time.Time{}
	for path, e := range fileCache {
		if oldest == "" || e.askedAt.Before(at) {
			oldest, at = path, e.askedAt
		}
	}
	return oldest
}

func onProjectFSEvent(projectPath string, entry *fileCacheEntry) {
	entry.mu.Lock()
	defer entry.mu.Unlock()
	if entry.closed {
		return
	}
	// Not pushed back by later events: a file written to without pause would
	// then keep the news of every other one waiting.
	if entry.debounce != nil {
		return
	}
	entry.debounce = time.AfterFunc(watchDebounceDelay, func() {
		entry.mu.Lock()
		if entry.closed {
			entry.mu.Unlock()
			return
		}
		entry.debounce = nil
		entry.invalidateLocked()
		defer notifyChanged(projectPath)
		keepWarm := !entry.usedAt.IsZero() && time.Since(entry.usedAt) <= keepWarmWindow
		if keepWarm && entry.rewalk == nil {
			entry.rewalk = time.AfterFunc(rewalkDelay, func() {
				entry.mu.Lock()
				if entry.closed {
					entry.mu.Unlock()
					return
				}
				entry.rewalk = nil
				entry.mu.Unlock()
				_, _ = refreshFileList(projectPath, entry)
			})
		}
		entry.mu.Unlock()
	})
}

// ListFiles returns all non-ignored project-relative file paths.
func ListFiles(projectPath string) []string {
	files, _ := ListFilesWithVersion(projectPath)
	return files
}

// ListFilesWithVersion returns the cached/refreshed file list along with its
// version number (which stays constant while the file set is unchanged).
func ListFilesWithVersion(projectPath string) ([]string, uint64) {
	if strings.TrimSpace(projectPath) == "" {
		return []string{}, 0
	}
	entry := getOrCreateEntry(projectPath)

	entry.mu.Lock()
	entry.usedAt = time.Now()
	if entry.files != nil && time.Now().Before(entry.expires) {
		out := append([]string(nil), entry.files...)
		ver := entry.fileVer
		entry.mu.Unlock()
		return out, ver
	}
	entry.mu.Unlock()

	return refreshFileList(projectPath, entry)
}

// ListFilesVersioned avoids re-sending the file slice when the caller already
// holds the current version.
func ListFilesVersioned(projectPath string, knownVersion uint64) VersionedFiles {
	files, ver := ListFilesWithVersion(projectPath)
	if knownVersion > 0 && knownVersion == ver {
		return VersionedFiles{Version: ver, Files: nil}
	}
	return VersionedFiles{Version: ver, Files: files}
}

func refreshFileList(projectPath string, entry *fileCacheEntry) ([]string, uint64) {
	for {
		entry.mu.Lock()
		if entry.files != nil && time.Now().Before(entry.expires) {
			out := append([]string(nil), entry.files...)
			ver := entry.fileVer
			entry.mu.Unlock()
			return out, ver
		}
		if entry.pending != nil {
			wait := entry.pending
			entry.mu.Unlock()
			<-wait
			continue
		}
		startVer := entry.version
		wait := make(chan struct{})
		entry.pending = wait
		entry.mu.Unlock()

		files := listProjectFiles(projectPath, defaultMaxFiles)

		entry.mu.Lock()
		entry.pending = nil
		var ver uint64
		if !entry.closed && entry.version == startVer {
			if entry.fileVer == 0 || !equalStringSlices(entry.files, files) {
				entry.version++
				entry.fileVer = entry.version
			}
			entry.files = files
			ttl := fileCacheTTL
			if entry.watcher != nil {
				ttl = watchedFileTTL
			}
			entry.expires = time.Now().Add(ttl)
			ver = entry.fileVer
		} else {
			ver = entry.version
		}
		close(wait)
		out := append([]string(nil), files...)
		entry.mu.Unlock()
		return out, ver
	}
}

func equalStringSlices(a, b []string) bool {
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

// walkProjectFiles walks the project tree concurrently while respecting both
// skipDirsFor and the project's .gitignore / .git/info/exclude chain.
func walkProjectFiles(projectPath string, maxFiles int) []string {
	seedFrames := loadIgnoreChain(projectPath, "")
	skip := skipDirsFor(projectPath)
	sem := make(chan struct{}, walkConcurrency)
	var found atomic.Int64

	var walk func(relDir string, parentFrames []*ignoreFrame) []string
	walk = func(relDir string, parentFrames []*ignoreFrame) []string {
		if int(found.Load()) >= maxFiles {
			return nil
		}
		abs := projectPath
		if relDir != "" {
			abs = filepath.Join(projectPath, filepath.FromSlash(relDir))
		}
		sem <- struct{}{}
		frames := parentFrames
		if relDir != "" {
			if local := loadDirIgnore(projectPath, relDir); local != nil {
				next := make([]*ignoreFrame, len(parentFrames)+1)
				copy(next, parentFrames)
				next[len(parentFrames)] = local
				frames = next
			}
		}
		entries, err := os.ReadDir(abs)
		<-sem
		if err != nil {
			return nil
		}

		localFiles := make([]string, 0, len(entries))
		var subDirs []string
		for _, e := range entries {
			if int(found.Load()) >= maxFiles {
				break
			}
			name := e.Name()
			childRel := name
			if relDir != "" {
				childRel = relDir + "/" + name
			}
			if e.IsDir() {
				if _, ok := skip[name]; ok {
					continue
				}
				if isIgnored(frames, childRel, true) {
					continue
				}
				subDirs = append(subDirs, childRel)
				continue
			}
			// A link to a file (CLAUDE.md -> AGENTS.md) is one of the files; a
			// link to a folder could lead back up the tree.
			if e.Type()&os.ModeSymlink != 0 {
				if st, err := os.Stat(filepath.Join(abs, name)); err != nil || !st.Mode().IsRegular() {
					continue
				}
			}
			if isIgnored(frames, childRel, false) {
				continue
			}
			if int(found.Add(1)) > maxFiles {
				break
			}
			localFiles = append(localFiles, childRel)
		}

		if len(subDirs) == 0 {
			return localFiles
		}
		if len(subDirs) == 1 {
			sub := walk(subDirs[0], frames)
			return append(localFiles, sub...)
		}

		results := make([][]string, len(subDirs))
		var wg sync.WaitGroup
		for i, dir := range subDirs {
			if int(found.Load()) >= maxFiles {
				break
			}
			wg.Add(1)
			go func(idx int, rel string) {
				defer wg.Done()
				results[idx] = walk(rel, frames)
			}(i, dir)
		}
		wg.Wait()

		total := len(localFiles)
		for _, sub := range results {
			total += len(sub)
		}
		out := make([]string, 0, total)
		out = append(out, localFiles...)
		for _, sub := range results {
			out = append(out, sub...)
		}
		return out
	}

	out := walk("", seedFrames)
	sort.Strings(out)
	if len(out) > maxFiles {
		out = out[:maxFiles]
	}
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
