package git

import (
	"os"
	"path/filepath"
	"strconv"
	"strings"
)

type Status struct {
	Path   string `json:"path"`
	IsRepo bool   `json:"isRepo"`
	Branch string `json:"branch"`
	Dirty  bool   `json:"dirty"`
	Ahead  int    `json:"ahead"`
	Behind int    `json:"behind"`
	// Error is set when git status failed, so a broken repo doesn't look clean.
	Error string `json:"error,omitempty"`
}

type File struct {
	Path       string `json:"path"`
	Code       string `json:"code"`
	Staged     bool   `json:"staged"`
	Unstaged   bool   `json:"unstaged"`
	Conflicted bool   `json:"conflicted,omitempty"`
	OldPath    string `json:"oldPath,omitempty"` // renames: where the file came from
}

type Snapshot struct {
	Status
	Upstream string `json:"upstream"`
	// HasRemote says there is somewhere to push a branch without an upstream.
	HasRemote bool `json:"hasRemote"`
	// Head is the checked-out commit, "" before the first one.
	Head       string `json:"head"`
	InProgress string `json:"inProgress"`
	StashCount int    `json:"stashCount"`
	Files      []File `json:"files"`
}

type StashEntry struct {
	Ref     string `json:"ref"`
	Message string `json:"message"`
	Age     string `json:"age"`
}

type Branch struct {
	Name    string `json:"name"`
	Current bool   `json:"current"`
	Date    int64  `json:"date"`
}

type Result struct {
	OK     bool   `json:"ok"`
	Stdout string `json:"stdout"`
	Stderr string `json:"stderr"`
	Cmd    string `json:"cmd"`
}

// Probe and LoadSnapshot live in coalesce.go so overlapping UI polls share
// one in-flight git status per path.

func ListStashes(path string) []StashEntry {
	root, err := findRoot(path)
	if err != nil || root == "" {
		return []StashEntry{}
	}
	// A log.date of the user's would have git name stashes by when, not by number.
	out, _, err := runRead(root, timeoutQuick, "-c", "log.date=default", "stash", "list", "--format=%gd%x00%s%x00%cr")
	if err != nil {
		return []StashEntry{}
	}
	return parseStashList(out)
}

func ListBranches(path string) []Branch {
	return listRefBranches(path, "refs/heads")
}

type BranchSet struct {
	Local   []string `json:"local"`
	Remote  []string `json:"remote"`
	Current string   `json:"current"`
}

func ListBranchSet(path string) BranchSet {
	local := ListBranches(path)
	remote := listRefBranches(path, "refs/remotes")
	set := BranchSet{
		Local:  make([]string, 0, len(local)),
		Remote: make([]string, 0, len(remote)),
	}
	for _, b := range local {
		set.Local = append(set.Local, b.Name)
		if b.Current {
			set.Current = b.Name
		}
	}
	for _, b := range remote {
		// Skip remote HEAD pointers like origin/HEAD.
		if strings.HasSuffix(b.Name, "/HEAD") {
			continue
		}
		set.Remote = append(set.Remote, b.Name)
	}
	if set.Current == "" {
		st := Probe(path)
		if st.IsRepo && st.Branch != "" && st.Branch != "HEAD" {
			set.Current = st.Branch
		}
	}
	return set
}

func listRefBranches(path, pattern string) []Branch {
	root, err := findRoot(path)
	if err != nil || root == "" {
		return []Branch{}
	}
	out, _, err := runRead(root, timeoutQuick, "for-each-ref",
		"--sort=-committerdate",
		"--format=%(refname:short)%00%(HEAD)%00%(committerdate:unix)",
		pattern)
	if err != nil {
		return []Branch{}
	}
	list := make([]Branch, 0)
	for _, line := range strings.Split(strings.TrimSpace(out), "\n") {
		if line == "" {
			continue
		}
		parts := strings.Split(line, "\x00")
		if len(parts) < 3 {
			continue
		}
		unix, _ := strconv.ParseInt(parts[2], 10, 64)
		list = append(list, Branch{
			Name:    parts[0],
			Current: strings.TrimSpace(parts[1]) == "*",
			Date:    unix,
		})
	}
	return list
}

func inspect(path string) (Status, branchInfo, []File) {
	st := Status{Path: path}
	if path == "" {
		return st, branchInfo{}, nil
	}
	root, err := findRoot(path)
	if err != nil || root == "" {
		return st, branchInfo{}, nil
	}
	st.IsRepo = true
	st.Path = root

	// -uall lists files inside new folders, so each can be diffed and staged.
	out, errb, err := runRead(root, timeoutQuick, "status", "--porcelain=v1", "-z", "-b", "-uall")
	if err != nil {
		st.Error = strings.TrimSpace(errb)
		if st.Error == "" {
			st.Error = err.Error()
		}
		return st, branchInfo{}, nil
	}
	br, files := parseStatus(out)
	st.Branch = br.Name
	st.Ahead = br.Ahead
	st.Behind = br.Behind
	st.Dirty = len(files) > 0
	return st, br, files
}

func findRoot(path string) (string, error) {
	info, err := os.Stat(path)
	if err != nil {
		return "", err
	}
	dir := path
	if !info.IsDir() {
		dir = filepath.Dir(path)
	}
	for {
		if _, err := os.Stat(filepath.Join(dir, ".git")); err == nil {
			return dir, nil
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			return "", os.ErrNotExist
		}
		dir = parent
	}
}

func inProgress(root string) string {
	dir := gitDir(root)
	if dir == "" {
		return ""
	}
	switch {
	case exists(filepath.Join(dir, "MERGE_HEAD")):
		return "merge"
	case exists(filepath.Join(dir, "rebase-merge")) || exists(filepath.Join(dir, "rebase-apply")):
		return "rebase"
	case exists(filepath.Join(dir, "CHERRY_PICK_HEAD")):
		return "cherry-pick"
	case exists(filepath.Join(dir, "REVERT_HEAD")):
		return "revert"
	}
	return ""
}

func detectInProgress(root string) string {
	return inProgress(root)
}

func gitDir(root string) string {
	p := filepath.Join(root, ".git")
	info, err := os.Stat(p)
	if err != nil {
		return ""
	}
	if info.IsDir() {
		return p
	}
	data, err := os.ReadFile(p)
	if err != nil {
		return ""
	}
	line := strings.TrimSpace(string(data))
	const prefix = "gitdir:"
	if len(line) < len(prefix) || !strings.EqualFold(line[:len(prefix)], prefix) {
		return ""
	}
	dir := strings.TrimSpace(line[len(prefix):])
	if dir == "" {
		return ""
	}
	if !filepath.IsAbs(dir) {
		dir = filepath.Join(root, dir)
	}
	return filepath.Clean(dir)
}

func exists(path string) bool {
	_, err := os.Stat(path)
	return err == nil
}
