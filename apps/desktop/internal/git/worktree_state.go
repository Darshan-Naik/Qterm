package git

import (
	"bytes"
	"errors"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
)

// WorktreeState is what there is to know of a linked worktree before it goes.
// Nothing is fetched and nothing is written: it is as up to date with a remote
// as the repository is.
type WorktreeState struct {
	// Uncommitted: changed or untracked files.
	Uncommitted bool
	// Doing is a merge, rebase or the like that was left halfway, "" for none.
	Doing string
	// OwnFiles are ignored files that are only here, or differ from the main
	// checkout's: an edited .env. Git deletes them without a word.
	OwnFiles []string
	// Nested: another worktree of the repository is in this one's folder, and
	// would go with it.
	Nested bool
	// OnBase: the repository's default branch itself is checked out in it.
	OnBase bool
	// Merged: all that was committed in it is in the default branch, by merge,
	// rebase or squash.
	Merged bool
	// Unchanged: nothing was ever committed in it.
	Unchanged bool
	// Unpushed is how many commits of its own no remote has.
	Unpushed int
	// Loose is how many of a detached one's commits are on no branch, tag or
	// remote. Those go with it.
	Loose int
	// LastActive is when git last did something in it, its making included.
	LastActive time.Time
}

// maxOwnFiles is how many own files are looked for: one is enough to keep it.
const maxOwnFiles = 20

// ReadWorktreeState looks at one linked worktree. An error means something
// couldn't be told, and then nothing about it is to be relied on.
func ReadWorktreeState(wt Worktree) (WorktreeState, error) {
	var s WorktreeState
	dir := gitDir(wt.Path)
	if dir == "" {
		return s, errors.New("not a worktree")
	}
	if _, err := revision(wt.Path, "HEAD^{commit}"); err != nil {
		return s, err
	}
	trees := ListWorktrees(wt.Path)
	if len(trees) == 0 {
		return s, errors.New("git didn't list the worktrees")
	}
	if s.Doing = inProgress(wt.Path); s.Doing == "" && exists(filepath.Join(dir, "BISECT_LOG")) {
		s.Doing = "bisect"
	}
	here := realPath(wt.Path)
	for _, t := range trees {
		at := realPath(t.Path)
		s.Nested = s.Nested || at != here && inFolder(at, here)
	}
	main := ""
	if !trees[0].Bare {
		main = trees[0].Path
	}
	var err error
	if s.Uncommitted, s.OwnFiles, err = onlyHere(wt.Path, main); err != nil {
		return s, err
	}
	log := readHeadLog(dir)
	s.LastActive = lastTouched(dir, log)
	return s, s.readCommits(wt, log)
}

// readCommits is where its commits are, other than here.
func (s *WorktreeState) readCommits(wt Worktree, log headLog) error {
	root := wt.Path
	branch, bases := baseRefs(root)
	s.OnBase = branch != "" && wt.Branch == branch

	elsewhere := []string{"--remotes"}
	if !s.OnBase {
		elsewhere = append(elsewhere, bases...)
	}
	var err error
	if s.Unpushed, err = countBeyond(root, []string{"HEAD"}, elsewhere); err != nil {
		return err
	}
	if wt.Branch == "HEAD" {
		own := []string{"HEAD"}
		if log.made != "" {
			own = append(own, log.made)
		}
		if s.Loose, err = countBeyond(root, own, []string{"--branches", "--tags", "--remotes"}); err != nil {
			return err
		}
	}
	if s.OnBase || len(bases) == 0 {
		return nil
	}

	ahead, err := countBeyond(root, []string{"HEAD"}, bases)
	if err != nil {
		return err
	}
	landed := func(head string) bool {
		return slices.ContainsFunc(bases, func(base string) bool { return landedOn(root, base, head) })
	}
	if ahead > 0 {
		s.Merged = landed("HEAD")
		return nil
	}
	// All of HEAD is there. Whether that is work that landed or none at all is
	// in what was done here, which git keeps for three months.
	if !log.known {
		return nil
	}
	if log.made == "" {
		s.Unchanged = true
		return nil
	}
	// It may have been committed here and then moved away from.
	s.Merged = landed(log.made)
	return nil
}

// baseRefs is the repository's default branch and the refs there are for it:
// its own, which is often behind, and the remote's.
func baseRefs(root string) (branch string, refs []string) {
	branch = strings.TrimPrefix(resolveReviewBase(root, ""), "origin/")
	if branch == "" {
		return "", nil
	}
	for _, ref := range []string{"refs/heads/" + branch, "refs/remotes/origin/" + branch} {
		if refExists(root, ref) {
			refs = append(refs, ref)
		}
	}
	return branch, refs
}

func revision(root, rev string) (string, error) {
	out, _, err := runRead(root, timeoutQuick, "rev-parse", "--verify", "--quiet", rev)
	return strings.TrimSpace(out), err
}

// countBeyond counts the commits of from that none of not has. A commit git has
// since thrown away counts for nothing.
func countBeyond(root string, from, not []string) (int, error) {
	args := append([]string{"rev-list", "--count", "--ignore-missing"}, from...)
	args = append(append(args, "--not"), not...)
	out, _, err := runRead(root, timeoutRead, args...)
	if err != nil {
		return 0, err
	}
	return strconv.Atoi(strings.TrimSpace(out))
}

// landedOn reports whether base has all of head: its commits as they are, each
// one rebased or picked, or all in one.
func landedOn(root, base, head string) bool {
	tree, err := revision(root, head+"^{tree}")
	if err != nil {
		return false
	}
	ahead, err := countBeyond(root, []string{head}, []string{base})
	if err != nil || ahead == 0 {
		return err == nil
	}
	// Merges are left out of this, and what was settled in one is only in it.
	picked, missing, err := cherry(root, base, head, nil)
	if err != nil {
		return false
	}
	if missing == 0 && picked == ahead {
		return true
	}
	fork, _, err := runRead(root, timeoutRead, "merge-base", base, head)
	if err != nil {
		return false
	}
	fork = strings.TrimSpace(fork)
	before, err := revision(root, fork+"^{tree}")
	if err != nil {
		return false
	}
	if tree == before {
		// The base was merged back in once it had it all.
		return picked+missing < ahead
	}
	return squashedInto(root, base, fork, tree)
}

// squashedInto makes the one commit a squash would have been, and looks for its
// like. It goes to a folder of its own, so the repository stays as it was.
func squashedInto(root, base, fork, tree string) bool {
	common := commonDir(root)
	if common == "" {
		return false
	}
	scratch, err := os.MkdirTemp("", "qterm-squash-")
	if err != nil {
		return false
	}
	defer os.RemoveAll(scratch)
	env := []string{
		"GIT_OBJECT_DIRECTORY=" + scratch,
		"GIT_ALTERNATE_OBJECT_DIRECTORIES=" + filepath.Join(common, "objects"),
	}
	out, _, err := runReadEnv(root, timeoutQuick, env,
		"-c", "user.name=qterm", "-c", "user.email=qterm@localhost", "commit-tree", tree, "-p", fork, "-m", "squashed")
	if err != nil {
		return false
	}
	picked, missing, err := cherry(root, base, strings.TrimSpace(out), env)
	return err == nil && picked == 1 && missing == 0
}

// cherry counts head's commits base has the like of, and those it hasn't.
func cherry(root, base, head string, env []string) (picked, missing int, err error) {
	out, _, err := runReadEnv(root, timeoutRead, env, "cherry", base, head)
	if err != nil {
		return 0, 0, err
	}
	for line := range strings.Lines(out) {
		if strings.HasPrefix(line, "-") {
			picked++
		} else {
			missing++
		}
	}
	return picked, missing, nil
}

// headLog is what git wrote down of a worktree's HEAD.
type headLog struct {
	known bool
	// made is the last commit that was made here, "" when none was.
	made string
	last time.Time
}

// madeHere are the entries of a commit made in the worktree, rather than one
// it went to.
var madeHere = regexp.MustCompile(`^(commit|cherry-pick|revert|am)\b|^(rebase|pull)\b.*\((pick|reword|edit|squash|fixup|continue)\)|^(merge|pull)\b.*: Merge made by`)

func readHeadLog(dir string) headLog {
	var log headLog
	raw, err := os.ReadFile(filepath.Join(dir, "logs", "HEAD"))
	if err != nil {
		return log
	}
	for line := range strings.Lines(string(raw)) {
		who, what, _ := strings.Cut(strings.TrimSpace(line), "\t")
		fields := strings.Fields(who)
		if len(fields) < 4 {
			continue
		}
		log.known = true
		if at, err := strconv.ParseInt(fields[len(fields)-2], 10, 64); err == nil {
			log.last = time.Unix(at, 0)
		}
		if madeHere.MatchString(what) {
			log.made = fields[1]
		}
	}
	return log
}

// lastTouched goes by the log rather than its file, which git rewrites when it
// tidies up, and by what is written when one is made and with every staged file.
func lastTouched(dir string, log headLog) time.Time {
	last := log.last
	for _, name := range []string{"index", "commondir"} {
		if info, err := os.Stat(filepath.Join(dir, name)); err == nil && info.ModTime().After(last) {
			last = info.ModTime()
		}
	}
	return last
}

// onlyHere is what of a checkout's files is in no commit: whether git sees
// changes, and the files it was told to look away from.
func onlyHere(root, main string) (uncommitted bool, own []string, err error) {
	out, _, err := runRead(root, timeoutRead, "status", "--porcelain=v1", "-z", "--untracked-files=normal", "--ignored=matching")
	if err != nil {
		return false, nil, err
	}
	for entry := range strings.SplitSeq(out, "\x00") {
		path, ignored := strings.CutPrefix(entry, "!! ")
		switch {
		case entry == "":
		case !ignored:
			uncommitted = true
		case len(own) >= maxOwnFiles || remade(path):
		case strings.HasSuffix(path, "/"):
			if folderDiffers(root, main, path) {
				own = append(own, path)
			}
		case differs(root, main, path):
			own = append(own, path)
		}
	}
	hidden, err := hiddenChanges(root, maxOwnFiles-len(own))
	return uncommitted, append(own, hidden...), err
}

// remadeNames are files and folders programs write again by themselves: what was
// installed, built or cached. A folder that isn't here may be anything, a
// database or notes, and is looked into.
var remadeNames = map[string]bool{
	".DS_Store": true, ".eslintcache": true, "next-env.d.ts": true,
	"node_modules": true, "bower_components": true, "vendor": true, "Pods": true, "Carthage": true,
	".venv": true, "venv": true, ".tox": true, ".nox": true, ".eggs": true, ".gradle": true, ".bundle": true,
	"dist": true, "build": true, "out": true, "target": true, "bin": true, "obj": true, "DerivedData": true,
	".next": true, ".nuxt": true, ".output": true, ".svelte-kit": true, ".astro": true, ".angular": true,
	".vite": true, ".vercel": true, ".expo": true, ".dart_tool": true, "storybook-static": true,
	".turbo": true, ".nx": true, ".cache": true, ".parcel-cache": true, ".sass-cache": true, ".swc": true,
	"__pycache__": true, ".pytest_cache": true, ".mypy_cache": true, ".ruff_cache": true, ".ipynb_checkpoints": true,
	"coverage": true, ".nyc_output": true, "htmlcov": true, "test-results": true, "playwright-report": true,
}

func remade(path string) bool {
	name := filepath.Base(path)
	return remadeNames[name] || strings.HasSuffix(name, ".tsbuildinfo") || strings.HasSuffix(name, ".pyc") || strings.HasSuffix(name, ".egg-info")
}

// maxFolderFiles is how many files of an ignored folder are compared. One with
// more counts as having its own.
const maxFolderFiles = 500

// folderDiffers reports an ignored folder with anything in it the main checkout
// has no identical one of. What can't be read counts as that.
func folderDiffers(root, main, folder string) bool {
	seen := 0
	found := errors.New("has its own")
	err := filepath.WalkDir(filepath.Join(root, folder), func(at string, d os.DirEntry, err error) error {
		switch {
		case err != nil:
			return err
		case d.IsDir() && remade(at):
			return filepath.SkipDir
		case d.IsDir() || remade(at):
			return nil
		}
		path, err := filepath.Rel(root, at)
		if err != nil {
			return err
		}
		if seen++; seen > maxFolderFiles || differs(root, main, path) {
			return found
		}
		return nil
	})
	return err != nil
}

// differs reports a file of root's own that main has no identical one of. Links
// have nothing of their own.
func differs(root, main, path string) bool {
	info, err := os.Lstat(filepath.Join(root, path))
	if err != nil || !info.Mode().IsRegular() {
		return false
	}
	if main == "" {
		return true
	}
	there, err := os.Stat(filepath.Join(main, path))
	if err != nil || !there.Mode().IsRegular() || there.Size() != info.Size() {
		return true
	}
	return !sameContent(filepath.Join(root, path), filepath.Join(main, path))
}

func sameContent(a, b string) bool {
	fa, err := os.Open(a)
	if err != nil {
		return false
	}
	defer fa.Close()
	fb, err := os.Open(b)
	if err != nil {
		return false
	}
	defer fb.Close()
	bufA, bufB := make([]byte, 32*1024), make([]byte, 32*1024)
	for {
		na, errA := io.ReadFull(fa, bufA)
		nb, errB := io.ReadFull(fb, bufB)
		if !bytes.Equal(bufA[:na], bufB[:nb]) {
			return false
		}
		if errA != nil || errB != nil {
			// Both at their end, and nothing else went wrong.
			return atEnd(errA) && atEnd(errB)
		}
	}
}

func atEnd(err error) bool { return err == io.EOF || err == io.ErrUnexpectedEOF }

// hiddenChanges are tracked files changed after git was told not to look at
// them (skip-worktree, assume-unchanged): status says nothing of those.
func hiddenChanges(root string, most int) ([]string, error) {
	out, _, err := runRead(root, timeoutRead, "ls-files", "-v", "-s", "-z")
	if err != nil {
		return nil, err
	}
	var changed []string
	for entry := range strings.SplitSeq(out, "\x00") {
		if len(changed) >= most {
			break
		}
		// "h 100644 <hash> 0\t<path>"
		if entry == "" || entry[0] != 'S' && (entry[0] < 'a' || entry[0] > 'z') {
			continue
		}
		about, path, ok := strings.Cut(entry, "\t")
		fields := strings.Fields(about)
		if !ok || len(fields) < 4 {
			continue
		}
		// One left out of a sparse checkout isn't there at all.
		info, err := os.Lstat(filepath.Join(root, path))
		if err != nil || !info.Mode().IsRegular() {
			continue
		}
		now, _, err := runRead(root, timeoutQuick, "hash-object", "--", path)
		if err != nil {
			return nil, err
		}
		if strings.TrimSpace(now) != fields[2] {
			changed = append(changed, path)
		}
	}
	return changed, nil
}
