package git

import (
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
)

const (
	fullContextFlag     = "-U999999"
	fullContextMaxChars = 2_000_000
	maxUntrackedFiles   = 200
	maxUntrackedBytes   = 1_048_576
)

type ReviewScope struct {
	Kind string `json:"kind"` // all | uncommitted | commit
	Base string `json:"base,omitempty"`
	Hash string `json:"hash,omitempty"`
}

type ReviewCommit struct {
	Hash    string `json:"hash"`
	Subject string `json:"subject"`
	Author  string `json:"author"`
	Ts      int64  `json:"ts"`
}

type ReviewDiff struct {
	OK          bool           `json:"ok"`
	Patch       string         `json:"patch,omitempty"`
	FullContext bool           `json:"fullContext,omitempty"`
	Base        *string        `json:"base"`
	Head        *string        `json:"head"`
	Commits     []ReviewCommit `json:"commits,omitempty"`
	Error       string         `json:"error,omitempty"`
}

type FileVersions struct {
	Original *string `json:"original"`
	Modified *string `json:"modified"`
	Language string  `json:"language"`
}

var commitHashRE = regexp.MustCompile(`^[0-9a-fA-F]{7,40}$`)

func GetReviewDiff(path string, scope ReviewScope) ReviewDiff {
	root, err := findRoot(path)
	if err != nil || root == "" {
		return ReviewDiff{Error: "not a git repository"}
	}
	head := currentBranch(root)

	switch scope.Kind {
	case "commit":
		if !commitHashRE.MatchString(scope.Hash) {
			return ReviewDiff{Error: "Not a commit."}
		}
		diff := diffWithContext(root, []string{"show", "--no-color", "--format=", "-M", "--diff-merges=first-parent", scope.Hash})
		if diff == nil {
			return ReviewDiff{Error: "That commit could not be read."}
		}
		return ReviewDiff{
			OK: true, Patch: diff.patch, FullContext: diff.fullContext,
			Base: nil, Head: head, Commits: []ReviewCommit{},
		}
	case "uncommitted":
		diff := diffWithContext(root, []string{"diff", "--no-color", "-M", "HEAD"})
		if diff == nil {
			return ReviewDiff{Error: "The working tree could not be read."}
		}
		patch := diff.patch + untrackedPatch(root, diff.fullContext)
		return ReviewDiff{
			OK: true, Patch: patch, FullContext: diff.fullContext,
			Base: nil, Head: head, Commits: []ReviewCommit{},
		}
	default: // all
		base := resolveReviewBase(root, scope.Base)
		if base == "" {
			return ReviewDiff{Error: "No branch to compare against was found."}
		}
		out, _, err := runRead(root, timeoutQuick, "merge-base", base, "HEAD")
		from := strings.TrimSpace(out)
		if err != nil || from == "" {
			return ReviewDiff{Error: "This branch has no history in common with " + base}
		}
		diff := diffWithContext(root, []string{"diff", "--no-color", "-M", from})
		if diff == nil {
			return ReviewDiff{Error: "The changes could not be read."}
		}
		patch := diff.patch + untrackedPatch(root, diff.fullContext)
		commits := listReviewCommits(root, from+"..HEAD")
		baseCopy := base
		return ReviewDiff{
			OK: true, Patch: patch, FullContext: diff.fullContext,
			Base: &baseCopy, Head: head, Commits: commits,
		}
	}
}

func GetFileVersions(path, filePath string, staged bool, commit, oldPath, base string) FileVersions {
	lang := detectLanguage(filePath)
	root, err := findRoot(path)
	if err != nil || root == "" {
		return FileVersions{Language: lang}
	}
	if commit != "" && base != "" {
		if !commitHashRE.MatchString(commit) || !commitHashRE.MatchString(base) {
			return FileVersions{Language: lang}
		}
		op := oldPath
		if op == "" {
			op = filePath
		}
		return FileVersions{
			Original: showAt(root, base, op),
			Modified: showAt(root, commit, filePath),
			Language: lang,
		}
	}
	if commit == "" && base != "" {
		// Branch review: the working tree against where this branch left base
		// (base "HEAD" is every uncommitted change, staged or not).
		if strings.HasPrefix(base, "-") {
			return FileVersions{Language: lang}
		}
		if _, _, err := runRead(root, timeoutQuick, "rev-parse", "--verify", "--quiet", base+"^{commit}"); err != nil {
			return FileVersions{Language: lang}
		}
		out, _, err := runRead(root, timeoutQuick, "merge-base", base, "HEAD")
		from := strings.TrimSpace(out)
		if err != nil || from == "" {
			return FileVersions{Language: lang}
		}
		op := oldPath
		if op == "" {
			op = filePath
		}
		return FileVersions{Original: showAt(root, from, op), Modified: readWorking(root, filePath), Language: lang}
	}
	if commit != "" {
		if !commitHashRE.MatchString(commit) {
			return FileVersions{Language: lang}
		}
		op := oldPath
		if op == "" {
			op = filePath
		}
		return FileVersions{
			Original: showAt(root, commit+"^", op),
			Modified: showAt(root, commit, filePath),
			Language: lang,
		}
	}
	if staged {
		op := oldPath
		if op == "" {
			op = filePath
		}
		return FileVersions{
			Original: showAt(root, "HEAD", op),
			Modified: showAt(root, "", filePath),
			Language: lang,
		}
	}
	original := showAt(root, "", filePath)
	modified := readWorking(root, filePath)
	if original == nil && modified != nil {
		original = showAt(root, "HEAD", filePath)
	}
	return FileVersions{Original: original, Modified: modified, Language: lang}
}

type patchResult struct {
	patch       string
	fullContext bool
}

func diffWithContext(root string, args []string) *patchResult {
	fullArgs := append([]string{}, args...)
	if len(fullArgs) > 0 {
		fullArgs = append([]string{fullArgs[0], fullContextFlag}, fullArgs[1:]...)
	}
	out, _, err := runRead(root, timeoutQuick, fullArgs...)
	if err == nil && len(out) <= fullContextMaxChars {
		return &patchResult{patch: out, fullContext: true}
	}
	shortArgs := append([]string{}, args...)
	if len(shortArgs) > 0 {
		shortArgs = append([]string{shortArgs[0], "-U3"}, shortArgs[1:]...)
	}
	out, _, err = runRead(root, timeoutQuick, shortArgs...)
	if err != nil {
		return nil
	}
	return &patchResult{patch: out, fullContext: false}
}

func untrackedPatch(root string, fullContext bool) string {
	out, _, err := runRead(root, timeoutQuick, "ls-files", "--others", "--exclude-standard", "-z")
	if err != nil {
		return ""
	}
	paths := strings.Split(out, "\x00")
	parts := make([]string, 0)
	count := 0
	ctx := "-U3"
	if fullContext {
		ctx = fullContextFlag
	}
	for _, p := range paths {
		if p == "" {
			continue
		}
		count++
		if count > maxUntrackedFiles {
			break
		}
		st, err := os.Stat(filepath.Join(root, p))
		if err != nil || !st.Mode().IsRegular() || st.Size() > maxUntrackedBytes {
			continue
		}
		diffOut, _, _ := runRead(root, timeoutQuick, "diff", "--no-color", "--no-index", ctx, "--", "/dev/null", p)
		if diffOut == "" {
			continue
		}
		if !strings.HasSuffix(diffOut, "\n") {
			diffOut += "\n"
		}
		parts = append(parts, diffOut)
	}
	return strings.Join(parts, "")
}

func listReviewCommits(root, rangeSpec string) []ReviewCommit {
	out, _, err := runRead(root, timeoutQuick, "log", "-n", "200", "--format=%H%x1f%s%x1f%an%x1f%ct", rangeSpec)
	if err != nil || out == "" {
		return []ReviewCommit{}
	}
	rows := strings.Split(strings.TrimSpace(out), "\n")
	commits := make([]ReviewCommit, 0, len(rows))
	for _, row := range rows {
		parts := strings.Split(row, "\x1f")
		if len(parts) < 4 {
			continue
		}
		ts, _ := strconv.ParseInt(parts[3], 10, 64)
		commits = append(commits, ReviewCommit{
			Hash: parts[0], Subject: parts[1], Author: parts[2], Ts: ts * 1000,
		})
	}
	return commits
}

func currentBranch(root string) *string {
	out, _, err := runRead(root, timeoutQuick, "rev-parse", "--abbrev-ref", "HEAD")
	b := strings.TrimSpace(out)
	if err != nil || b == "" || b == "HEAD" {
		return nil
	}
	return &b
}

func resolveReviewBase(root, requested string) string {
	if requested != "" && refExists(root, requested) {
		return requested
	}
	out, _, err := runRead(root, timeoutQuick, "symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD")
	if err == nil {
		if from := strings.TrimSpace(out); from != "" {
			return from
		}
	}
	for _, name := range []string{"main", "master", "develop", "origin/main", "origin/master", "origin/develop"} {
		if refExists(root, name) {
			return name
		}
	}
	return ""
}

func refExists(root, ref string) bool {
	_, _, err := runRead(root, timeoutQuick, "rev-parse", "--verify", "--quiet", ref)
	return err == nil
}

func showAt(root, rev, filePath string) *string {
	var out string
	var err error
	if rev == "" {
		out, _, err = runRead(root, timeoutQuick, "show", ":"+filePath)
	} else {
		out, _, err = runRead(root, timeoutQuick, "show", rev+":"+filePath)
	}
	if err != nil {
		return nil
	}
	return &out
}

func readWorking(root, filePath string) *string {
	buf, err := os.ReadFile(filepath.Join(root, filepath.FromSlash(filePath)))
	if err != nil {
		return nil
	}
	s := string(buf)
	return &s
}

func detectLanguage(path string) string {
	ext := strings.ToLower(filepath.Ext(path))
	switch ext {
	case ".ts":
		return "typescript"
	case ".tsx":
		return "typescriptreact"
	case ".js", ".mjs", ".cjs":
		return "javascript"
	case ".jsx":
		return "javascriptreact"
	case ".go":
		return "go"
	case ".py":
		return "python"
	case ".rs":
		return "rust"
	case ".java":
		return "java"
	case ".json":
		return "json"
	case ".md", ".mdx":
		return "markdown"
	case ".css":
		return "css"
	case ".html", ".htm":
		return "html"
	case ".yml", ".yaml":
		return "yaml"
	case ".toml":
		return "toml"
	case ".sh":
		return "shell"
	default:
		return "plaintext"
	}
}
