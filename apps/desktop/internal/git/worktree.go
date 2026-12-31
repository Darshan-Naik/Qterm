package git

import (
	"os"
	"path/filepath"
	"regexp"
	"slices"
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
	// Prunable: its folder is gone and git only remembers it.
	Prunable bool `json:"prunable,omitempty"`
}

type WorktreeAddResult struct {
	OK     bool     `json:"ok"`
	Path   string   `json:"path"`
	Branch string   `json:"branch"`
	Stdout string   `json:"stdout"`
	Stderr string   `json:"stderr"`
	Cmd    string   `json:"cmd"`
	Copied []string `json:"copied,omitempty"`
	Linked []string `json:"linked,omitempty"`
	Setup  string   `json:"setupCommand,omitempty"`
	// NewBranch: the branch was made with it, not one that was there already.
	NewBranch bool `json:"newBranch,omitempty"`
}

type WorktreeAddOptions struct {
	// Relative or absolute path for the new worktree. Empty uses
	// .worktree/<branch-dir> under the repo root.
	Path string `json:"path"`
	// New branch name (-b). Empty keeps git's default (basename of path).
	NewBranch string `json:"newBranch"`
	// Existing branch / tag / commit to check out, or start point for NewBranch.
	Commitish string `json:"commitish"`
	// UseExisting checks NewBranch out as it is when there is one by that name.
	UseExisting bool `json:"useExisting,omitempty"`
	Detach      bool `json:"detach"`
	Force       bool `json:"force"`
	// Ignored folders to symlink from the main checkout (newline / comma list).
	Shared string `json:"shared"`
	// Optional setup script body; when set, Setup on the result is a bash command.
	SetupScript string `json:"setupScript"`
}

type WorktreeSuggest struct {
	Path                string   `json:"path"`
	Branch              string   `json:"branch"`
	BaseBranch          string   `json:"baseBranch"`
	UnavailableBranches []string `json:"unavailableBranches"`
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
	root = mainCheckout(root)
	want := wantedBranch(opts)
	if name := NormalizeBranchName(opts.NewBranch); opts.UseExisting && name != "" && slices.Contains(ListBranchSet(root).Local, name) {
		opts.NewBranch, opts.Commitish = "", name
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

	existing := worktreeAt(root, dest)
	if existing != nil && !existing.Prunable {
		if want != "" && want != existing.Branch {
			return WorktreeAddResult{
				Stderr: dest + " is already a worktree on " + existing.Branch,
				Cmd:    "git worktree add",
			}
		}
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
	// Where git still remembers a deleted worktree it wants to be told.
	if opts.Force || existing != nil {
		args = append(args, "--force")
	}
	if opts.Detach {
		args = append(args, "--detach")
	} else if nb := strings.TrimSpace(opts.NewBranch); nb != "" {
		nb = NormalizeBranchName(nb)
		if !ValidBranchName(nb) {
			return WorktreeAddResult{Stderr: invalidBranchMsg, Cmd: "git worktree add"}
		}
		// Started from another branch on a remote, it would push there.
		if tracksAnother(nb, opts.Commitish) {
			args = append(args, "--no-track")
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

	res.NewBranch = !opts.Detach && strings.TrimSpace(opts.NewBranch) != ""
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

// mainCheckout is the repo's own folder when root is one of its worktrees, so
// a worktree made from another isn't nested inside it.
func mainCheckout(root string) string {
	if trees := ListWorktrees(root); len(trees) > 0 && !trees[0].Bare && isDir(trees[0].Path) {
		return trees[0].Path
	}
	return root
}

func isDir(path string) bool {
	st, err := os.Stat(path)
	return err == nil && st.IsDir()
}

// wantedBranch is the branch opts leave checked out, or "" when it isn't one
// that can be told from the options.
func wantedBranch(opts WorktreeAddOptions) string {
	if opts.Detach {
		return ""
	}
	return NormalizeBranchName(opts.NewBranch)
}

func tracksAnother(branch, start string) bool {
	start = strings.TrimSpace(start)
	return start != "" && start != branch && !strings.HasSuffix(start, "/"+branch)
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
