package fsx

import (
	"context"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
)

// LineHit is a whole line a needle was found on.
type LineHit struct {
	Path string // project-relative, slash separated
	Line int    // one-based
	Text string
}

const linesPerFile = 25

// LinesContaining is every line of the project's files that contains needle,
// matching case, at most limit of them. Ignored files and the folders the file
// list skips are left out. Unlike Search, the lines come back whole, for a
// caller that reads what is on them.
func LinesContaining(ctx context.Context, projectPath, needle string, limit int) []LineHit {
	if needle == "" || limit <= 0 {
		return nil
	}
	if rg := ripgrepPath(projectPath); rg != "" {
		args := []string{
			"--json", "--fixed-strings", "--case-sensitive", "--no-messages", "--no-config", "--no-require-git",
			"--max-count", strconv.Itoa(linesPerFile), "--max-filesize", "2M",
			"--glob", "!.git", "--glob", "!.worktree",
		}
		for dir := range skipDirsFor(projectPath) {
			args = append(args, "--glob", "!"+dir+"/")
		}
		args = append(args, "--", needle, ".")
		var hits []LineHit
		if streamRipgrep(ctx, rg, projectPath, args, func(m rgMatch) bool {
			hits = append(hits, LineHit{Path: m.path(), Line: m.Data.LineNumber, Text: m.text()})
			return len(hits) < limit
		}) {
			sortHits(hits)
			return hits
		}
	}
	return scanLines(ctx, projectPath, needle, limit)
}

func scanLines(ctx context.Context, projectPath, needle string, limit int) []LineHit {
	files := ListFiles(projectPath)
	paths := make([]string, len(files))
	for i, rel := range files {
		paths[i] = filepath.Join(projectPath, filepath.FromSlash(rel))
	}
	found := filesContainingScan(ctx, paths, needle)
	var hits []LineHit
	for i, rel := range files {
		if !found[paths[i]] {
			continue
		}
		st, err := os.Stat(paths[i])
		if err != nil || st.Size() > maxFileBytes {
			continue
		}
		raw, err := os.ReadFile(paths[i])
		if err != nil || looksBinary(raw) {
			continue
		}
		inFile := 0
		for n, line := range strings.Split(string(raw), "\n") {
			if !strings.Contains(line, needle) {
				continue
			}
			hits = append(hits, LineHit{Path: rel, Line: n + 1, Text: strings.TrimRight(line, "\r")})
			if inFile++; len(hits) >= limit || inFile >= linesPerFile {
				break
			}
		}
		if len(hits) >= limit {
			break
		}
	}
	sortHits(hits)
	return hits
}

func sortHits(hits []LineHit) {
	sort.Slice(hits, func(i, j int) bool {
		if hits[i].Path != hits[j].Path {
			return hits[i].Path < hits[j].Path
		}
		return hits[i].Line < hits[j].Line
	})
}
