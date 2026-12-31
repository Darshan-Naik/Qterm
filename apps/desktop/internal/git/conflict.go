package git

import (
	"errors"
	"strings"
)

// ResolveConflict takes one side's version of each path and stages it. Where
// that side deleted the file, the file goes. A path whose conflict is already
// settled is left as it is.
func ResolveConflict(cwd string, paths []string, side string) Result {
	side = strings.TrimSpace(side)
	if side != "ours" && side != "theirs" {
		return Result{Stderr: "side must be ours or theirs", Cmd: "git checkout"}
	}
	paths = cleanPaths(paths)
	if len(paths) == 0 {
		return Result{Stderr: "no paths", Cmd: "git checkout"}
	}
	return withRoot(cwd, func(root string) Result {
		cmd := "git checkout --" + side
		sides, err := conflictSides(root)
		if err != nil {
			return Result{Stderr: err.Error(), Cmd: cmd}
		}
		var failed []string
		for _, path := range paths {
			has, conflicted := sides[path]
			if !conflicted {
				continue
			}
			steps := [][]string{{"checkout", "--" + side, "--", path}, {"add", "--", path}}
			if !has[side] {
				steps = [][]string{{"rm", "--quiet", "--", path}}
			}
			for _, args := range steps {
				out, errb, err := run(root, timeoutMutate, args...)
				if r := resultFrom(err, out, errb, args...); !r.OK {
					failed = append(failed, path+": "+r.Stderr)
					break
				}
			}
		}
		if len(failed) > 0 {
			return Result{Stderr: strings.Join(failed, "\n"), Cmd: cmd}
		}
		return Result{OK: true, Cmd: cmd}
	})
}

// conflictSides is every path still in conflict, and which sides have the
// file: a side missing from it deleted it.
func conflictSides(root string) (map[string]map[string]bool, error) {
	out, errb, err := runRead(root, timeoutQuick, "ls-files", "--unmerged", "-z")
	if err != nil {
		return nil, errors.New(resultFrom(err, out, errb).Stderr)
	}
	sides := map[string]map[string]bool{}
	for _, record := range strings.Split(out, "\x00") {
		// "<mode> <object> <stage>\t<path>"
		meta, path, ok := strings.Cut(record, "\t")
		if !ok {
			continue
		}
		if sides[path] == nil {
			sides[path] = map[string]bool{}
		}
		switch meta[len(meta)-1] {
		case '2':
			sides[path]["ours"] = true
		case '3':
			sides[path]["theirs"] = true
		}
	}
	return sides, nil
}

// ContinueOperation continues a paused merge/rebase/cherry-pick/revert.
func ContinueOperation(cwd string) Result {
	return runOperationStep(cwd, "continue")
}

// AbortOperation aborts a paused merge/rebase/cherry-pick/revert.
func AbortOperation(cwd string) Result {
	return runOperationStep(cwd, "abort")
}

func runOperationStep(cwd, step string) Result {
	return withRoot(cwd, func(root string) Result {
		op := detectInProgress(root)
		if op == "" {
			return Result{Stderr: "No merge, rebase, cherry-pick, or revert in progress.", Cmd: "git"}
		}
		args := []string{op, "--" + step}
		out, errb, err := run(root, timeoutHooks, args...)
		return resultFrom(err, out, errb, args...)
	})
}
