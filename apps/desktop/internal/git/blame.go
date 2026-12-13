package git

import (
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
)

// BlameCommit is metadata for one commit referenced by blame lines.
type BlameCommit struct {
	Hash    string `json:"hash"`
	Author  string `json:"author"`
	TS      int64  `json:"ts"`
	Summary string `json:"summary"`
}

// Blame is who last changed each line of a file on disk.
// Lines[i] is a commit hash, or empty when the line is not committed yet.
type Blame struct {
	Commits map[string]BlameCommit `json:"commits"`
	Lines   []string               `json:"lines"`
}

var blameHeader = regexp.MustCompile(`^([0-9a-f]{40}) \d+ \d+`)

// relToRoot normalizes a file path (repo-relative, cwd-relative, or absolute)
// to be relative to the git repository root.
func relToRoot(root, cwd, path string) string {
	p := strings.TrimSpace(path)
	if p == "" {
		return ""
	}
	if filepath.IsAbs(p) {
		if rel, err := filepath.Rel(root, p); err == nil && !strings.HasPrefix(rel, "..") {
			return filepath.ToSlash(rel)
		}
		return p
	}
	if cwd != "" && filepath.Clean(cwd) != filepath.Clean(root) {
		if _, err := os.Stat(filepath.Join(root, p)); err != nil {
			cand := filepath.Join(cwd, p)
			if _, err2 := os.Stat(cand); err2 == nil {
				if rel, err3 := filepath.Rel(root, cand); err3 == nil && !strings.HasPrefix(rel, "..") {
					return filepath.ToSlash(rel)
				}
			}
		}
	}
	return p
}

// GetBlame returns porcelain blame for path relative to the repo, or nil when
// git cannot blame (untracked file, missing path, not a repo).
func GetBlame(cwd, path string) *Blame {
	root, err := findRoot(cwd)
	if err != nil || root == "" || strings.TrimSpace(path) == "" {
		return nil
	}
	rel := relToRoot(root, cwd, path)
	out, _, err := runRead(root, timeoutQuick, "blame", "--porcelain", "--", rel)
	if err != nil {
		return nil
	}
	commits := map[string]BlameCommit{}
	lines := make([]string, 0)
	var current *BlameCommit
	for _, row := range strings.Split(out, "\n") {
		if m := blameHeader.FindStringSubmatch(row); m != nil {
			hash := m[1]
			if existing, ok := commits[hash]; ok {
				c := existing
				current = &c
			} else {
				current = &BlameCommit{Hash: hash}
			}
			continue
		}
		if current == nil {
			continue
		}
		switch {
		case strings.HasPrefix(row, "author "):
			current.Author = strings.TrimPrefix(row, "author ")
		case strings.HasPrefix(row, "author-time "):
			sec, _ := strconv.ParseInt(strings.TrimPrefix(row, "author-time "), 10, 64)
			current.TS = sec * 1000
		case strings.HasPrefix(row, "summary "):
			current.Summary = strings.TrimPrefix(row, "summary ")
		case strings.HasPrefix(row, "\t"):
			if allZeros(current.Hash) {
				lines = append(lines, "")
			} else {
				commits[current.Hash] = *current
				lines = append(lines, current.Hash)
			}
			current = nil
		}
	}
	return &Blame{Commits: commits, Lines: lines}
}

func allZeros(hash string) bool {
	for _, c := range hash {
		if c != '0' {
			return false
		}
	}
	return len(hash) > 0
}

// FileHistoryEntry is one commit that touched a file.
type FileHistoryEntry struct {
	Hash      string `json:"hash"`
	ShortHash string `json:"shortHash"`
	Author    string `json:"author"`
	Email     string `json:"email"`
	TS        int64  `json:"ts"`
	Subject   string `json:"subject"`
	Path      string `json:"path"`
	OldPath   string `json:"oldPath,omitempty"`
}

// GetFileHistory lists commits that touched path, following renames.
func GetFileHistory(cwd, path string, limit int) []FileHistoryEntry {
	if limit <= 0 {
		limit = 50
	}
	root, err := findRoot(cwd)
	if err != nil || root == "" || strings.TrimSpace(path) == "" {
		return []FileHistoryEntry{}
	}
	rel := relToRoot(root, cwd, path)
	sep := "\x1f"
	mark := "\x1e"
	format := mark + strings.Join([]string{"%H", "%h", "%an", "%ae", "%at", "%s"}, sep)
	out, _, err := runRead(root, timeoutQuick,
		"log", "--follow", "-M", "-n"+strconv.Itoa(limit),
		"--name-status", "--pretty=format:"+format, "--", rel,
	)
	if err != nil {
		return []FileHistoryEntry{}
	}
	outEntries := make([]FileHistoryEntry, 0)
	for _, block := range strings.Split(out, mark) {
		parts := strings.Split(block, "\n")
		if len(parts) == 0 || strings.TrimSpace(parts[0]) == "" {
			continue
		}
		cols := strings.Split(parts[0], sep)
		if len(cols) < 6 {
			continue
		}
		ts, _ := strconv.ParseInt(cols[4], 10, 64)
		entry := FileHistoryEntry{
			Hash: cols[0], ShortHash: cols[1], Author: cols[2], Email: cols[3],
			TS: ts * 1000, Subject: cols[5], Path: path,
		}
		for _, row := range parts[1:] {
			change := strings.Split(row, "\t")
			if len(change) < 2 {
				continue
			}
			if (change[0][0] == 'R' || change[0][0] == 'C') && len(change) >= 3 {
				entry.OldPath = change[1]
				entry.Path = change[2]
			} else {
				entry.Path = change[1]
			}
			break
		}
		outEntries = append(outEntries, entry)
	}
	return outEntries
}
