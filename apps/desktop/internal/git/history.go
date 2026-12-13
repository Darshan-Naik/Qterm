package git

import (
	"strings"
)

// CommitFile is one file a commit changed, relative to its first parent.
type CommitFile struct {
	Status  string `json:"status"` // A | M | D | R | C | T
	Path    string `json:"path"`
	OldPath string `json:"oldPath,omitempty"`
}

// CommitDetail is what the history view shows when a commit is opened.
type CommitDetail struct {
	OK     bool         `json:"ok"`
	Hash   string       `json:"hash"`
	Body   string       `json:"body"`
	Parent string       `json:"parent"`
	Files  []CommitFile `json:"files"`
	Error  string       `json:"error,omitempty"`
}

// GetCommitDetail reads a commit's message body and changed files. A merge
// lists what it brought in (first parent), matching how the graph reads.
func GetCommitDetail(path, hash string) CommitDetail {
	hash = strings.TrimSpace(hash)
	if !commitHashRE.MatchString(hash) {
		return CommitDetail{Error: "Not a commit.", Files: []CommitFile{}}
	}
	root, err := findRoot(path)
	if err != nil || root == "" {
		return CommitDetail{Error: "not a git repository", Files: []CommitFile{}}
	}
	meta, _, err := runRead(root, timeoutQuick, "show", "-s", "--format=%H%x00%P%x00%b", hash)
	if err != nil {
		return CommitDetail{Error: "That commit could not be read.", Files: []CommitFile{}}
	}
	parts := strings.SplitN(meta, "\x00", 3)
	d := CommitDetail{OK: true, Files: []CommitFile{}}
	if len(parts) == 3 {
		d.Hash = strings.TrimSpace(parts[0])
		if ps := strings.Fields(parts[1]); len(ps) > 0 {
			d.Parent = ps[0]
		}
		d.Body = strings.TrimSpace(parts[2])
	}
	out, _, err := runRead(root, timeoutQuick, "show", "--format=", "--name-status", "-z", "-M", "--diff-merges=first-parent", hash)
	if err == nil {
		d.Files = parseNameStatusZ(out)
	}
	return d
}

// parseNameStatusZ reads `--name-status -z`: `X\0path\0`, or
// `Rnn\0old\0new\0` for renames and copies.
func parseNameStatusZ(out string) []CommitFile {
	parts := strings.Split(out, "\x00")
	files := make([]CommitFile, 0, len(parts)/2)
	for i := 0; i < len(parts); i++ {
		code := strings.TrimSpace(parts[i])
		if code == "" {
			continue
		}
		status := code[:1]
		if (status == "R" || status == "C") && i+2 < len(parts) {
			files = append(files, CommitFile{Status: status, OldPath: parts[i+1], Path: parts[i+2]})
			i += 2
			continue
		}
		if i+1 < len(parts) {
			files = append(files, CommitFile{Status: status, Path: parts[i+1]})
			i++
		}
	}
	return files
}

// CheckoutCommit moves HEAD to a commit, detached. Local changes ride along
// when git allows it, as with a branch switch.
func CheckoutCommit(path, hash string) Result {
	hash = strings.TrimSpace(hash)
	if !commitHashRE.MatchString(hash) {
		return Result{Stderr: "Not a commit.", Cmd: "git checkout --detach"}
	}
	return withRoot(path, func(root string) Result {
		args := []string{"checkout", "--detach", hash}
		out, errb, err := run(root, timeoutMutate, args...)
		return resultFrom(err, out, errb, args...)
	})
}

// RevertCommit adds a commit that undoes hash (for a merge, what it brought
// in). A conflict pauses it like any other operation, so the panel's
// continue / abort controls take over.
func RevertCommit(path, hash string) Result {
	return replayCommit(path, hash, "revert")
}

// CherryPickCommit applies hash on top of the current branch.
func CherryPickCommit(path, hash string) Result {
	return replayCommit(path, hash, "cherry-pick")
}

func replayCommit(path, hash, op string) Result {
	hash = strings.TrimSpace(hash)
	if !commitHashRE.MatchString(hash) {
		return Result{Stderr: "Not a commit.", Cmd: "git " + op}
	}
	return withRoot(path, func(root string) Result {
		args := []string{"-c", "core.editor=true", op}
		if op == "revert" {
			args = append(args, "--no-edit")
		}
		if isMergeCommit(root, hash) {
			args = append(args, "-m", "1")
		}
		args = append(args, hash)
		out, errb, err := run(root, timeoutHooks, args...)
		return resultFrom(err, out, errb, args...)
	})
}

func isMergeCommit(root, hash string) bool {
	out, _, err := runRead(root, timeoutQuick, "rev-list", "--parents", "-n1", hash)
	if err != nil {
		return false
	}
	return len(strings.Fields(out)) > 2
}

// CreateBranchAt makes a branch pointing at hash without switching to it.
func CreateBranchAt(path, name, hash string) Result {
	name = NormalizeBranchName(name)
	hash = strings.TrimSpace(hash)
	if !ValidBranchName(name) {
		return Result{Stderr: invalidBranchMsg, Cmd: "git branch"}
	}
	if !commitHashRE.MatchString(hash) {
		return Result{Stderr: "Not a commit.", Cmd: "git branch"}
	}
	return withRoot(path, func(root string) Result {
		args := []string{"branch", "--", name, hash}
		out, errb, err := run(root, timeoutMutate, args...)
		r := resultFrom(err, out, errb, args...)
		if !r.OK && strings.Contains(strings.ToLower(r.Stderr), "already exists") {
			r.Stderr = "A branch named " + name + " already exists."
		}
		return r
	})
}

// CreateTag tags hash; a message makes it an annotated tag.
func CreateTag(path, name, hash, message string) Result {
	name = strings.TrimSpace(name)
	hash = strings.TrimSpace(hash)
	if !ValidBranchName(name) || strings.HasPrefix(name, "-") {
		return Result{Stderr: "Invalid tag name.", Cmd: "git tag"}
	}
	if !commitHashRE.MatchString(hash) {
		return Result{Stderr: "Not a commit.", Cmd: "git tag"}
	}
	return withRoot(path, func(root string) Result {
		args := []string{"tag", name, hash}
		if msg := strings.TrimSpace(message); msg != "" {
			args = []string{"tag", "-a", "-m", msg, name, hash}
		}
		out, errb, err := run(root, timeoutMutate, args...)
		r := resultFrom(err, out, errb, args...)
		if !r.OK && strings.Contains(strings.ToLower(r.Stderr), "already exists") {
			r.Stderr = "Tag " + name + " already exists."
		}
		return r
	})
}

// PushTag publishes one tag to origin.
func PushTag(path, name string) Result {
	name = strings.TrimSpace(name)
	if !ValidBranchName(name) || strings.HasPrefix(name, "-") {
		return Result{Stderr: "Invalid tag name.", Cmd: "git push origin"}
	}
	return withRoot(path, func(root string) Result {
		args := []string{"push", "origin", "refs/tags/" + name}
		out, errb, err := run(root, timeoutNetwork, args...)
		return resultFrom(err, out, errb, args...)
	})
}

// headUnpushed reports whether HEAD is a commit with a parent that no remote
// branch contains yet, so taking it back rewrites nothing anyone else has.
func headUnpushed(root string) bool {
	if _, _, err := runRead(root, timeoutQuick, "rev-parse", "--verify", "--quiet", "HEAD~1"); err != nil {
		return false
	}
	out, _, err := runRead(root, timeoutQuick, "for-each-ref", "--contains", "HEAD", "--format=%(refname)", "refs/remotes")
	if err != nil {
		return false
	}
	return strings.TrimSpace(out) == ""
}

// UndoLastCommit takes the latest commit back off the branch and leaves its
// changes staged. Refused once the commit is on a remote.
func UndoLastCommit(path string) Result {
	return withRoot(path, func(root string) Result {
		if !headUnpushed(root) {
			return Result{Stderr: "The last commit is already pushed.", Cmd: "git reset --soft HEAD~1"}
		}
		args := []string{"reset", "--soft", "HEAD~1"}
		out, errb, err := run(root, timeoutMutate, args...)
		return resultFrom(err, out, errb, args...)
	})
}
