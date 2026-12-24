package git

import (
	"strings"
)

// Folder-level actions from the changes list: one git call for every file
// under the folder, so the index lock is taken once.

func cleanPaths(files []string) []string {
	out := make([]string, 0, len(files))
	seen := map[string]bool{}
	for _, f := range files {
		f = strings.TrimSpace(f)
		if f == "" || seen[f] {
			continue
		}
		seen[f] = true
		out = append(out, f)
	}
	return out
}

// StagePaths stages the given files (deletions included).
func StagePaths(path string, files []string) Result {
	files = cleanPaths(files)
	if len(files) == 0 {
		return Result{Stderr: "no files", Cmd: "git add"}
	}
	return withRoot(path, func(root string) Result {
		args := append([]string{"add", "--"}, files...)
		out, errb, err := run(root, timeoutMutate, args...)
		return resultFrom(err, out, errb, args...)
	})
}

// UnstagePaths moves the given files out of the index, keeping their edits.
func UnstagePaths(path string, files []string) Result {
	files = cleanPaths(files)
	if len(files) == 0 {
		return Result{Stderr: "no files", Cmd: "git restore --staged"}
	}
	return withRoot(path, func(root string) Result {
		_, _, status := inspect(root)
		return unstage(root, withRenameSources(files, status)...)
	})
}

// unstage takes paths out of the index. Before the first commit there is
// nothing to restore them from, so they are dropped from it instead.
func unstage(root string, paths ...string) Result {
	args := []string{"restore", "--staged", "--"}
	if _, _, err := runRead(root, timeoutQuick, "rev-parse", "--verify", "--quiet", "HEAD"); err != nil {
		args = []string{"rm", "--cached", "-r", "--quiet", "--"}
	}
	args = append(args, paths...)
	out, errb, err := run(root, timeoutMutate, args...)
	return resultFrom(err, out, errb, args...)
}

// withRenameSources adds where each staged rename came from. A rename is two
// changes in the index, and undoing only the new name leaves the old one
// staged as deleted.
func withRenameSources(files []string, status []File) []string {
	from := map[string]string{}
	for _, f := range status {
		if f.Code[0] == 'R' && f.OldPath != "" {
			from[f.Path] = f.OldPath
		}
	}
	out := append([]string{}, files...)
	for _, f := range files {
		if old := from[f]; old != "" {
			out = append(out, old)
		}
	}
	return out
}

// DiscardPaths drops the given files' changes the way Discard does for one:
// from the Changes list the staged half survives, from the Staged list the
// files go back to HEAD, and untracked files are removed.
func DiscardPaths(path string, files []string, staged bool) Result {
	files = cleanPaths(files)
	if len(files) == 0 {
		return Result{Stderr: "no files", Cmd: "git restore"}
	}
	return withRoot(path, func(root string) Result {
		st, _, status := inspect(root)
		if !st.IsRepo {
			return Result{Stderr: "not a git repository"}
		}
		untrackedSet := map[string]bool{}
		for _, f := range status {
			if f.Code == "??" {
				untrackedSet[f.Path] = true
			}
		}
		var untracked, tracked []string
		for _, f := range files {
			if untrackedSet[f] {
				untracked = append(untracked, f)
			} else {
				tracked = append(tracked, f)
			}
		}
		last := Result{OK: true}
		if len(tracked) > 0 {
			args := []string{"restore", "--worktree"}
			if staged {
				args = []string{"restore", "--staged", "--worktree", "--source=HEAD"}
				tracked = withRenameSources(tracked, status)
			}
			args = append(append(args, "--"), tracked...)
			out, errb, err := run(root, timeoutMutate, args...)
			last = resultFrom(err, out, errb, args...)
			if !last.OK {
				return last
			}
		}
		if len(untracked) > 0 {
			args := append([]string{"clean", "-fd", "--"}, untracked...)
			out, errb, err := run(root, timeoutMutate, args...)
			last = resultFrom(err, out, errb, args...)
		}
		return last
	})
}
