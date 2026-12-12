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
		args := append([]string{"restore", "--staged", "--"}, files...)
		out, errb, err := run(root, timeoutMutate, args...)
		return resultFrom(err, out, errb, args...)
	})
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
			}
			args = append(append(args, "--"), tracked...)
			out, errb, err := run(root, timeoutMutate, args...)
			last = resultFrom(err, out, errb, args...)
			if !last.OK {
				return last
			}
		}
		if len(untracked) > 0 {
			args := append([]string{"clean", "-f", "--"}, untracked...)
			out, errb, err := run(root, timeoutMutate, args...)
			last = resultFrom(err, out, errb, args...)
		}
		return last
	})
}
