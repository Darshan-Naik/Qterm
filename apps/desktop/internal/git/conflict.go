package git

import (
	"strings"
)

// ResolveConflict checks out ours/theirs for each path and stages the result.
// When the chosen side deleted the file, the path is removed instead.
func ResolveConflict(cwd string, paths []string, side string) Result {
	side = strings.TrimSpace(side)
	if side != "ours" && side != "theirs" {
		return Result{Stderr: "side must be ours or theirs", Cmd: "git checkout"}
	}
	if len(paths) == 0 {
		return Result{Stderr: "no paths", Cmd: "git checkout"}
	}
	return withRoot(cwd, func(root string) Result {
		errors := make([]string, 0)
		for _, path := range paths {
			path = strings.TrimSpace(path)
			if path == "" {
				continue
			}
			checkoutArgs := []string{"checkout", "--" + side, "--", path}
			_, errb, err := run(root, timeoutMutate, checkoutArgs...)
			var doneArgs []string
			if err == nil {
				doneArgs = []string{"add", "--", path}
			} else {
				doneArgs = []string{"rm", "--quiet", "--", path}
			}
			_, errb2, err2 := run(root, timeoutMutate, doneArgs...)
			if err2 != nil {
				msg := strings.TrimSpace(errb2)
				if msg == "" {
					msg = strings.TrimSpace(errb)
				}
				errors = append(errors, path+": "+msg)
			}
		}
		if len(errors) > 0 {
			return Result{Stderr: strings.Join(errors, "\n"), Cmd: "git checkout --" + side}
		}
		return Result{OK: true, Cmd: "git checkout --" + side}
	})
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
		args := []string{"-c", "core.editor=true", op, "--" + step}
		out, errb, err := runWithEnv(root, timeoutMutate, []string{"GIT_EDITOR=true"}, args...)
		return resultFrom(err, out, errb, args...)
	})
}
