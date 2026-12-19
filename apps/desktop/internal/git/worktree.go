package git

import (
	"os"
	"path/filepath"
	"regexp"
	"strings"
)

// WorktreeDir is where linked worktrees created by the app live, relative to
// the main checkout. Nested so they stay discoverable with the repo.
const WorktreeDir = ".worktree"

const excludeLine = "/" + WorktreeDir + "/"

type Worktree struct {
	Path   string `json:"path"`
	Branch string `json:"branch"`
	Bare   bool   `json:"bare"`
	Locked bool   `json:"locked"`
	Main   bool   `json:"main"`
}

type WorktreeAddResult struct {
	OK      bool     `json:"ok"`
	Path    string   `json:"path"`
	Branch  string   `json:"branch"`
	Stdout  string   `json:"stdout"`
	Stderr  string   `json:"stderr"`
	Cmd     string   `json:"cmd"`
	Copied  []string `json:"copied,omitempty"`
	Linked  []string `json:"linked,omitempty"`
	Setup   string   `json:"setupCommand,omitempty"`
}

type WorktreeAddOptions struct {
	// Relative or absolute path for the new worktree. Empty uses
	// .worktree/<branch-dir> under the repo root.
	Path string `json:"path"`
	// New branch name (-b). Empty keeps git's default (basename of path).
	NewBranch string `json:"newBranch"`
	// Existing branch / tag / commit to check out, or start point for NewBranch.
	Commitish string `json:"commitish"`
	Detach    bool   `json:"detach"`
	Force     bool   `json:"force"`
	// Ignored folders to symlink from the main checkout (newline / comma list).
	Shared string `json:"shared"`
	// Optional setup script body; when set, Setup on the result is a bash command.
	SetupScript string `json:"setupScript"`
}

type WorktreeSuggest struct {
	Path                 string   `json:"path"`
	Branch               string   `json:"branch"`
	BaseBranch           string   `json:"baseBranch"`
	UnavailableBranches  []string `json:"unavailableBranches"`
}

var nonDirSafe = regexp.MustCompile(`[^a-zA-Z0-9._-]+`)

func ListWorktrees(path string) []Worktree {
	root, err := findRoot(path)
	if err != nil || root == "" {
		return []Worktree{}
	}
	out, _, err := runRead(root, timeoutQuick, "worktree", "list", "--porcelain")
	if err != nil {
		return []Worktree{}
	}
	return parseWorktreeList(out)
}

// AddWorktree creates a linked worktree on a new branch under .worktree/.
// Kept for the simple create flow (branch name only).
func AddWorktree(path, branch string) WorktreeAddResult {
	branch = NormalizeBranchName(branch)
	if !ValidBranchName(branch) {
		return WorktreeAddResult{Stderr: invalidBranchMsg, Cmd: "git worktree add"}
	}
	return AddWorktreeOpts(path, WorktreeAddOptions{
		Path:      filepath.Join(WorktreeDir, BranchToDirName(branch)),
		NewBranch: branch,
	})
}

func AddWorktreeOpts(path string, opts WorktreeAddOptions) WorktreeAddResult {
	root, err := findRoot(path)
	if err != nil || root == "" {
		return WorktreeAddResult{Stderr: "not a git repository", Cmd: "git worktree add"}
	}

	rel := strings.TrimSpace(opts.Path)
	if rel == "" {
		name := strings.TrimSpace(opts.NewBranch)
		if name == "" {
			name = strings.TrimSpace(opts.Commitish)
		}
		if name == "" {
			name = "worktree"
		}
		rel = filepath.Join(WorktreeDir, BranchToDirName(name))
	}
	dest := rel
	if !filepath.IsAbs(dest) {
		dest = filepath.Join(root, dest)
	}
	dest = filepath.Clean(dest)

	if existing := worktreeAt(root, dest); existing != nil {
		return WorktreeAddResult{
			OK:     true,
			Path:   existing.Path,
			Branch: existing.Branch,
			Cmd:    "git worktree add",
		}
	}
	if _, err := os.Stat(dest); err == nil {
		return WorktreeAddResult{
			Stderr: dest + " already exists and isn’t a worktree of this repo",
			Cmd:    "git worktree add",
		}
	}

	if strings.HasPrefix(dest, root+string(filepath.Separator)) {
		_ = ensureWorktreeExcluded(root)
	}

	args := []string{"worktree", "add"}
	if opts.Force {
		args = append(args, "--force")
	}
	if opts.Detach {
		args = append(args, "--detach")
	} else if nb := strings.TrimSpace(opts.NewBranch); nb != "" {
		nb = NormalizeBranchName(nb)
		if !ValidBranchName(nb) {
			return WorktreeAddResult{Stderr: invalidBranchMsg, Cmd: "git worktree add"}
		}
		args = append(args, "-b", nb)
	}
	args = append(args, dest)
	if cs := strings.TrimSpace(opts.Commitish); cs != "" {
		args = append(args, cs)
	}

	out, errb, err := run(root, timeoutMutate, args...)
	r := resultFrom(err, out, errb, args...)
	res := WorktreeAddResult{OK: r.OK, Stdout: r.Stdout, Stderr: r.Stderr, Cmd: r.Cmd}
	if !res.OK {
		return res
	}

	created := worktreeAt(root, dest)
	if created != nil {
		res.Path = created.Path
		res.Branch = created.Branch
	} else {
		res.Path = dest
		res.Branch = strings.TrimSpace(opts.NewBranch)
	}

	res.Copied = CopyWorktreeIncludes(root, res.Path)
	res.Linked = LinkWorktreeShared(root, res.Path, opts.Shared)
	if len(res.Linked) > 0 {
		_ = ensureSharedExcluded(root, res.Linked)
	}
	if cmd, err := PrepareSetupCommand(root, res.Path, res.Branch, opts.SetupScript); err == nil {
		res.Setup = cmd
	}
	return res
}

func SuggestWorktree(path string) WorktreeSuggest {
	root, err := findRoot(path)
	if err != nil || root == "" {
		return WorktreeSuggest{}
	}
	trees := ListWorktrees(root)
	unavailable := make([]string, 0)
	usedDirs := map[string]struct{}{}
	for _, wt := range trees {
		if wt.Branch != "" && wt.Branch != "HEAD" {
			unavailable = append(unavailable, wt.Branch)
		}
		usedDirs[filepath.Base(wt.Path)] = struct{}{}
	}
	taken := map[string]struct{}{}
	for _, b := range ListBranches(root) {
		taken[b.Name] = struct{}{}
	}
	for _, b := range unavailable {
		taken[b] = struct{}{}
	}

	branch := ""
	for i := 1; i < 1000; i++ {
		candidate := "wt-" + itoa(i)
		dir := BranchToDirName(candidate)
		if _, ok := taken[candidate]; ok {
			continue
		}
		if _, ok := usedDirs[dir]; ok {
			continue
		}
		branch = candidate
		break
	}
	if branch == "" {
		branch = "wt-" + itoa(int(os.Getpid()))
	}

	base := ""
	st := Probe(root)
	if st.IsRepo {
		base = st.Branch
	}
	return WorktreeSuggest{
		Path:                filepath.Join(WorktreeDir, BranchToDirName(branch)),
		Branch:              branch,
		BaseBranch:          base,
		UnavailableBranches: unavailable,
	}
}

func RemoveWorktree(path, worktreePath string, force bool) Result {
	return RemoveWorktreeWithCleanup(path, worktreePath, force, "")
}

// RemoveWorktreeWithCleanup runs an optional cleanup script in the worktree,
// then removes it. Cleanup failures abort the remove unless force is set.
func RemoveWorktreeWithCleanup(path, worktreePath string, force bool, cleanupScript string) Result {
	worktreePath = strings.TrimSpace(worktreePath)
	if worktreePath == "" {
		return Result{Stderr: "empty worktree path", Cmd: "git worktree remove"}
	}
	return withRoot(path, func(root string) Result {
		trees := ListWorktrees(root)
		var target *Worktree
		for i := range trees {
			if samePath(trees[i].Path, worktreePath) {
				target = &trees[i]
				break
			}
		}
		if target == nil {
			return Result{Stderr: "not a worktree of this repository", Cmd: "git worktree remove"}
		}
		if target.Main {
			return Result{Stderr: "Cannot remove the main worktree", Cmd: "git worktree remove"}
		}
		if cmd, err := PrepareCleanupCommand(root, target.Path, target.Branch, cleanupScript); err != nil {
			return Result{Stderr: err.Error(), Cmd: "worktree cleanup"}
		} else if cmd != "" {
			out, errb, err := runShell(target.Path, timeoutNetwork, cmd)
			if err != nil && !force {
				return Result{OK: false, Stdout: out, Stderr: strings.TrimSpace(errb), Cmd: cmd}
			}
		}
		args := []string{"worktree", "remove"}
		if force {
			args = append(args, "--force")
		}
		args = append(args, target.Path)
		out, errb, err := run(root, timeoutMutate, args...)
		r := resultFrom(err, out, errb, args...)
		if !r.OK && isDirtyWorktree(r.Stderr) {
			r.Stderr = "Worktree has local changes"
		}
		return r
	})
}

func PruneWorktrees(path string) Result {
	return withRoot(path, func(root string) Result {
		args := []string{"worktree", "prune"}
		out, errb, err := run(root, timeoutMutate, args...)
		return resultFrom(err, out, errb, args...)
	})
}

func BranchToDirName(branch string) string {
	s := nonDirSafe.ReplaceAllString(branch, "-")
	s = strings.Trim(s, "-")
	if s == "" {
		return "worktree"
	}
	return s
}

func ensureWorktreeExcluded(cwd string) bool {
	return ensureExcluded(cwd, []string{excludeLine}, "linked worktrees created in-repo")
}

func ensureSharedExcluded(cwd string, entries []string) bool {
	lines := make([]string, 0, len(entries))
	for _, e := range entries {
		lines = append(lines, "/"+strings.TrimPrefix(e, "/"))
	}
	return ensureExcluded(cwd, lines, "shared folders linked into worktrees")
}

func ensureExcluded(cwd string, lines []string, why string) bool {
	common := gitCommonDir(cwd)
	if common == "" {
		return false
	}
	infoDir := filepath.Join(common, "info")
	excludePath := filepath.Join(infoDir, "exclude")
	current := ""
	if data, err := os.ReadFile(excludePath); err == nil {
		current = string(data)
	} else if err := os.MkdirAll(infoDir, 0o755); err != nil {
		return false
	}
	present := map[string]struct{}{}
	for _, line := range strings.Split(current, "\n") {
		present[strings.TrimSpace(line)] = struct{}{}
	}
	missing := make([]string, 0)
	for _, line := range lines {
		if _, ok := present[line]; !ok {
			missing = append(missing, line)
		}
	}
	if len(missing) == 0 {
		return true
	}
	prefix := ""
	if len(current) > 0 && !strings.HasSuffix(current, "\n") {
		prefix = "\n"
	}
	body := prefix + "# qterm: " + why + "\n" + strings.Join(missing, "\n") + "\n"
	f, err := os.OpenFile(excludePath, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o644)
	if err != nil {
		return false
	}
	_, err = f.WriteString(body)
	_ = f.Close()
	return err == nil
}

func gitCommonDir(cwd string) string {
	out, _, err := runRead(cwd, timeoutQuick, "rev-parse", "--path-format=absolute", "--git-common-dir")
	if err != nil {
		return ""
	}
	return strings.TrimSpace(out)
}

func worktreeAt(root, dest string) *Worktree {
	for _, wt := range ListWorktrees(root) {
		if samePath(wt.Path, dest) {
			w := wt
			return &w
		}
	}
	return nil
}

func samePath(a, b string) bool {
	aa, errA := filepath.Abs(a)
	bb, errB := filepath.Abs(b)
	if errA == nil && errB == nil {
		a, b = filepath.Clean(aa), filepath.Clean(bb)
	} else {
		a, b = filepath.Clean(a), filepath.Clean(b)
	}
	if a == b {
		return true
	}
	ia, errA := os.Stat(a)
	ib, errB := os.Stat(b)
	if errA != nil || errB != nil {
		return false
	}
	return os.SameFile(ia, ib)
}

// IsDirtyWorktreeError reports whether a failed remove was refused because
// the worktree has uncommitted work.
func IsDirtyWorktreeError(stderr string) bool { return isDirtyWorktree(stderr) }

func isDirtyWorktree(stderr string) bool {
	s := strings.ToLower(stderr)
	return strings.Contains(s, "contains modified") ||
		strings.Contains(s, "not a valid path") && strings.Contains(s, "dirty") ||
		strings.Contains(s, "use --force")
}

func itoa(n int) string {
	if n == 0 {
		return "0"
	}
	var b [16]byte
	i := len(b)
	for n > 0 {
		i--
		b[i] = byte('0' + n%10)
		n /= 10
	}
	return string(b[i:])
}
