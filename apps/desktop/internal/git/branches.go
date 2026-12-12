package git

import (
	"strings"
)

// CheckoutRemoteBranch switches to a remote branch such as origin/feature.
// It checks out the local branch of the same name when there is one, else
// creates it tracking the remote.
func CheckoutRemoteBranch(path, remoteBranch string) Result {
	remoteBranch = strings.TrimSpace(remoteBranch)
	slash := strings.Index(remoteBranch, "/")
	if slash <= 0 || slash == len(remoteBranch)-1 || !ValidBranchName(remoteBranch) {
		return Result{Stderr: invalidBranchMsg, Cmd: "git checkout --track"}
	}
	local := remoteBranch[slash+1:]
	if !ValidBranchName(local) {
		return Result{Stderr: invalidBranchMsg, Cmd: "git checkout --track"}
	}
	return withRoot(path, func(root string) Result {
		if !refExists(root, "refs/remotes/"+remoteBranch) {
			return Result{Stderr: remoteBranch + " was not found. Fetch and try again.", Cmd: "git checkout --track " + remoteBranch}
		}
		args := []string{"checkout", local}
		if !refExists(root, "refs/heads/"+local) {
			args = []string{"checkout", "-b", local, "--track", "refs/remotes/" + remoteBranch}
		}
		out, errb, err := run(root, timeoutMutate, args...)
		return resultFrom(err, out, errb, args...)
	})
}
