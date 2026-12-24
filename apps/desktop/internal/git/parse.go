package git

import (
	"strconv"
	"strings"
)

type branchInfo struct {
	Name     string
	Upstream string
	Ahead    int
	Behind   int
}

// parseStatus reads `status --porcelain=v1 -z -b`: records end in NUL and
// paths are written as they are, so no name needs unescaping. A rename's
// record is followed by one with the path it came from.
func parseStatus(out string) (branchInfo, []File) {
	var br branchInfo
	files := make([]File, 0)
	records := strings.Split(out, "\x00")
	for i := 0; i < len(records); i++ {
		record := records[i]
		if strings.HasPrefix(record, "## ") {
			br = parseBranchLine(record)
			continue
		}
		f, ok := parseFileRecord(record)
		if !ok {
			continue
		}
		if (f.Code[0] == 'R' || f.Code[0] == 'C') && i+1 < len(records) {
			i++
			f.OldPath = records[i]
		}
		files = append(files, f)
	}
	return br, files
}

func parseBranchLine(line string) branchInfo {
	line = strings.TrimPrefix(line, "## ")
	var br branchInfo
	if strings.HasPrefix(line, "HEAD (no branch)") {
		br.Name = "HEAD"
		return br
	}
	line = strings.TrimPrefix(line, "No commits yet on ")
	line = strings.TrimPrefix(line, "Initial commit on ")

	rest := line
	if i := strings.Index(line, " ["); i >= 0 {
		rest = line[:i]
		inner := strings.TrimSuffix(line[i+2:], "]")
		br.Ahead, br.Behind = parseAheadBehind(inner)
	}
	name, upstream, ok := strings.Cut(rest, "...")
	br.Name = strings.TrimSpace(name)
	if ok {
		br.Upstream = strings.TrimSpace(upstream)
	}
	return br
}

func parseAheadBehind(s string) (ahead, behind int) {
	for _, part := range strings.Split(s, ",") {
		part = strings.TrimSpace(part)
		switch {
		case strings.HasPrefix(part, "ahead "):
			ahead, _ = strconv.Atoi(strings.TrimSpace(strings.TrimPrefix(part, "ahead ")))
		case strings.HasPrefix(part, "behind "):
			behind, _ = strconv.Atoi(strings.TrimSpace(strings.TrimPrefix(part, "behind ")))
		}
	}
	return
}

func parseFileRecord(record string) (File, bool) {
	if len(record) < 4 || record[2] != ' ' {
		return File{}, false
	}
	code := record[:2]
	conflicted := isConflictCode(code)
	return File{
		// A folder git won't look into (another repo) ends in a slash.
		Path:       strings.TrimSuffix(record[3:], "/"),
		Code:       code,
		Staged:     !conflicted && code[0] != ' ' && code[0] != '?',
		Unstaged:   conflicted || code[1] != ' ' || code == "??",
		Conflicted: conflicted,
	}, true
}

func isConflictCode(code string) bool {
	if len(code) < 2 {
		return false
	}
	x, y := code[0], code[1]
	if x == 'U' || y == 'U' {
		return true
	}
	// Both added / both deleted during a merge.
	return x == y && (x == 'A' || x == 'D')
}

func parseStashList(out string) []StashEntry {
	list := make([]StashEntry, 0)
	for _, line := range strings.Split(strings.TrimSpace(out), "\n") {
		if line == "" {
			continue
		}
		parts := strings.Split(line, "\x00")
		s := StashEntry{Ref: strings.TrimSpace(parts[0])}
		if s.Ref == "" {
			continue
		}
		if len(parts) > 1 {
			s.Message = strings.TrimSpace(parts[1])
		}
		if len(parts) > 2 {
			s.Age = strings.TrimSpace(parts[2])
		}
		list = append(list, s)
	}
	return list
}

func parseWorktreeList(out string) []Worktree {
	list := make([]Worktree, 0)
	var cur Worktree
	flush := func() {
		if cur.Path == "" {
			return
		}
		if cur.Branch == "" {
			cur.Branch = "HEAD"
		}
		if len(list) == 0 {
			cur.Main = true
		}
		list = append(list, cur)
		cur = Worktree{}
	}
	for _, line := range strings.Split(out, "\n") {
		line = strings.TrimSpace(line)
		if line == "" {
			flush()
			continue
		}
		key, val, ok := strings.Cut(line, " ")
		if !ok {
			switch line {
			case "bare":
				cur.Bare = true
			case "locked":
				cur.Locked = true
			case "detached":
				cur.Branch = "HEAD"
			case "prunable":
				cur.Prunable = true
			}
			continue
		}
		switch key {
		case "worktree":
			flush()
			cur.Path = val
		case "branch":
			cur.Branch = strings.TrimPrefix(val, "refs/heads/")
		case "locked":
			cur.Locked = true
		case "prunable":
			cur.Prunable = true
		}
	}
	flush()
	return list
}

func stashRef(ref string) (string, bool) {
	ref = strings.TrimSpace(ref)
	if ref == "" {
		return "stash@{0}", true
	}
	if !strings.HasPrefix(ref, "stash@{") || !strings.HasSuffix(ref, "}") {
		return "", false
	}
	return ref, true
}
