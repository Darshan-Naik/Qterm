package git

import (
	"path/filepath"
	"strings"
)

// CommitMessageSuggestion is a locally derived commit message from staged changes.
type CommitMessageSuggestion struct {
	OK      bool   `json:"ok"`
	Message string `json:"message"`
	Error   string `json:"error,omitempty"`
}

// SuggestCommitMessage builds a short message from the staged diff and file list.
// Prefers a focused subject when one file dominates; otherwise summarizes the set.
func SuggestCommitMessage(cwd string) CommitMessageSuggestion {
	root, err := findRoot(cwd)
	if err != nil || root == "" {
		return CommitMessageSuggestion{Error: "not a git repository"}
	}
	snap := LoadSnapshot(root)
	staged := make([]File, 0)
	for _, f := range snap.Files {
		if f.Staged && !f.Conflicted {
			staged = append(staged, f)
		}
	}
	if len(staged) == 0 {
		return CommitMessageSuggestion{Error: "Stage files to suggest a message"}
	}

	statOut, _, _ := runRead(root, timeoutQuick, "diff", "--cached", "--numstat")
	adds, dels := 0, 0
	for _, line := range strings.Split(statOut, "\n") {
		fields := strings.Fields(line)
		if len(fields) < 3 {
			continue
		}
		a, d := parseIntDefault(fields[0]), parseIntDefault(fields[1])
		adds += a
		dels += d
	}

	subject := summarizeStaged(staged, adds, dels)
	bodyLines := make([]string, 0, len(staged))
	for _, f := range staged {
		letter := statusLetter(f.Code)
		bodyLines = append(bodyLines, "- "+letter+" "+f.Path)
	}
	msg := subject
	if len(staged) > 1 && len(bodyLines) <= 12 {
		msg = subject + "\n\n" + strings.Join(bodyLines, "\n")
	}
	return CommitMessageSuggestion{OK: true, Message: msg}
}

func summarizeStaged(files []File, adds, dels int) string {
	if len(files) == 1 {
		f := files[0]
		base := filepath.Base(f.Path)
		switch {
		case f.Code == "A " || strings.HasPrefix(f.Code, "A"):
			return "Add " + base
		case f.Code == "D " || strings.HasPrefix(f.Code, "D"):
			return "Remove " + base
		case f.Code[0] == 'R':
			return "Rename " + base
		default:
			return "Update " + base
		}
	}

	dirs := map[string]int{}
	kinds := map[string]int{}
	for _, f := range files {
		dir := filepath.Dir(f.Path)
		if dir == "." {
			dir = ""
		}
		dirs[dir]++
		kinds[statusLetter(f.Code)]++
	}

	topDir := ""
	topCount := 0
	for d, n := range dirs {
		if n > topCount {
			topDir, topCount = d, n
		}
	}

	verb := "Update"
	switch {
	case kinds["A"] == len(files):
		verb = "Add"
	case kinds["D"] == len(files):
		verb = "Remove"
	case kinds["A"] > 0 && kinds["M"] > 0:
		verb = "Adjust"
	}

	scope := "files"
	if topDir != "" && topCount >= (len(files)+1)/2 {
		scope = topDir
	} else if len(files) <= 4 {
		names := make([]string, 0, len(files))
		for _, f := range files {
			names = append(names, filepath.Base(f.Path))
		}
		scope = strings.Join(names, ", ")
	}

	suffix := ""
	if adds+dels > 0 {
		suffix = ""
		_ = adds
		_ = dels
	}
	return verb + " " + scope + suffix
}

func statusLetter(code string) string {
	xy := (code + "  ")[:2]
	if xy == "??" {
		return "U"
	}
	if xy[0] != ' ' && xy[0] != '?' {
		return string(xy[0])
	}
	if xy[1] != ' ' {
		return string(xy[1])
	}
	return "?"
}

func parseIntDefault(s string) int {
	n := 0
	for _, c := range s {
		if c < '0' || c > '9' {
			return 0
		}
		n = n*10 + int(c-'0')
	}
	return n
}
