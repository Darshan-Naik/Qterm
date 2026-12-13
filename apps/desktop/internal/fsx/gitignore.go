package fsx

import (
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
)

// ignoreRule is one compiled pattern line from a .gitignore or .git/info/exclude.
type ignoreRule struct {
	negated  bool
	dirOnly  bool
	basename bool // true when pattern contains no '/' (matches any path segment)
	re       *regexp.Regexp
}

// ignoreFrame holds the rules loaded from a single .gitignore (or repo exclude)
// anchored at baseRel (project-relative slash path; "" for root).
type ignoreFrame struct {
	baseRel string
	rules   []ignoreRule
}

var (
	commonDirMu    sync.RWMutex
	commonDirCache = map[string]string{} // projectPath → resolved shared git dir ("" if not a repo)
)

func clearCommonDirCache(projectPath string) {
	commonDirMu.Lock()
	delete(commonDirCache, projectPath)
	commonDirMu.Unlock()
}

// resolveGitCommonDir mirrors git's own resolution (handling linked worktrees
// where .git is a file pointing via gitdir + commondir) without spawning git.
func resolveGitCommonDir(projectPath string) string {
	commonDirMu.RLock()
	if cached, ok := commonDirCache[projectPath]; ok {
		commonDirMu.RUnlock()
		return cached
	}
	commonDirMu.RUnlock()

	resolved := resolveGitCommonDirUncached(projectPath)
	commonDirMu.Lock()
	commonDirCache[projectPath] = resolved
	commonDirMu.Unlock()
	return resolved
}

func resolveGitCommonDirUncached(projectPath string) string {
	dotGit := filepath.Join(projectPath, ".git")
	st, err := os.Stat(dotGit)
	if err != nil {
		return ""
	}
	if st.IsDir() {
		return dotGit
	}
	raw, err := os.ReadFile(dotGit)
	if err != nil {
		return ""
	}
	gitDir := ""
	for _, line := range strings.Split(string(raw), "\n") {
		trimmed := strings.TrimSpace(line)
		if strings.HasPrefix(trimmed, "gitdir:") {
			target := strings.TrimSpace(strings.TrimPrefix(trimmed, "gitdir:"))
			if target == "" {
				continue
			}
			if filepath.IsAbs(target) {
				gitDir = filepath.Clean(target)
			} else {
				gitDir = filepath.Clean(filepath.Join(projectPath, target))
			}
			break
		}
	}
	if gitDir == "" {
		return ""
	}
	commonRaw, err := os.ReadFile(filepath.Join(gitDir, "commondir"))
	if err != nil {
		return gitDir
	}
	rel := strings.TrimSpace(string(commonRaw))
	if rel == "" {
		return gitDir
	}
	if filepath.IsAbs(rel) {
		return filepath.Clean(rel)
	}
	return filepath.Clean(filepath.Join(gitDir, rel))
}

func loadDirIgnore(projectPath, relDir string) *ignoreFrame {
	abs := filepath.Join(projectPath, ".gitignore")
	if relDir != "" {
		abs = filepath.Join(projectPath, filepath.FromSlash(relDir), ".gitignore")
	}
	buf, err := os.ReadFile(abs)
	if err != nil {
		return nil
	}
	rules := parseIgnoreRules(string(buf))
	if len(rules) == 0 {
		return nil
	}
	return &ignoreFrame{baseRel: relDir, rules: rules}
}

// loadIgnoreChain builds the ancestor chain of matchers from .git/info/exclude
// and root .gitignore down through relDir.
func loadIgnoreChain(projectPath, relDir string) []*ignoreFrame {
	frames := make([]*ignoreFrame, 0, 4)
	if commonDir := resolveGitCommonDir(projectPath); commonDir != "" {
		if buf, err := os.ReadFile(filepath.Join(commonDir, "info", "exclude")); err == nil {
			if rules := parseIgnoreRules(string(buf)); len(rules) > 0 {
				frames = append(frames, &ignoreFrame{baseRel: "", rules: rules})
			}
		}
	}
	if root := loadDirIgnore(projectPath, ""); root != nil {
		frames = append(frames, root)
	}
	clean := CleanRel(relDir)
	if clean == "" {
		return frames
	}
	acc := ""
	for _, seg := range strings.Split(clean, "/") {
		if acc == "" {
			acc = seg
		} else {
			acc += "/" + seg
		}
		if frame := loadDirIgnore(projectPath, acc); frame != nil {
			frames = append(frames, frame)
		}
	}
	return frames
}

// isIgnored evaluates gitignore rules in order from outer to inner frames;
// later matching rules override earlier ones (supporting `!` negation).
func isIgnored(frames []*ignoreFrame, relPath string, isDir bool) bool {
	if len(frames) == 0 {
		return false
	}
	ignored := false
	for _, frame := range frames {
		var rel string
		if frame.baseRel == "" {
			rel = relPath
		} else if relPath == frame.baseRel {
			continue
		} else if strings.HasPrefix(relPath, frame.baseRel+"/") {
			rel = relPath[len(frame.baseRel)+1:]
		} else {
			continue
		}
		if rel == "" {
			continue
		}
		base := rel
		if idx := strings.LastIndexByte(rel, '/'); idx >= 0 {
			base = rel[idx+1:]
		}
		for _, r := range frame.rules {
			if r.dirOnly && !isDir {
				continue
			}
			matched := false
			if r.basename {
				matched = r.re.MatchString(base)
			} else {
				matched = r.re.MatchString(rel)
			}
			if matched {
				ignored = !r.negated
			}
		}
	}
	return ignored
}

func parseIgnoreRules(content string) []ignoreRule {
	lines := strings.Split(content, "\n")
	out := make([]ignoreRule, 0, len(lines))
	for _, raw := range lines {
		line := strings.TrimSuffix(raw, "\r")
		// Trim unescaped trailing spaces.
		for strings.HasSuffix(line, " ") && !strings.HasSuffix(line, `\ `) {
			line = line[:len(line)-1]
		}
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		negated := false
		if strings.HasPrefix(line, "!") {
			negated = true
			line = line[1:]
		} else if strings.HasPrefix(line, `\#`) || strings.HasPrefix(line, `\!`) {
			line = line[1:]
		}
		if line == "" {
			continue
		}
		dirOnly := false
		if strings.HasSuffix(line, "/") {
			dirOnly = true
			line = strings.TrimRight(line, "/")
		}
		if line == "" {
			continue
		}
		anchored := strings.HasPrefix(line, "/")
		if anchored {
			line = strings.TrimLeft(line, "/")
		}
		if line == "" {
			continue
		}
		hasSlash := strings.Contains(line, "/")
		basename := !anchored && !hasSlash
		re := compileIgnorePattern(line)
		if re == nil {
			continue
		}
		out = append(out, ignoreRule{
			negated:  negated,
			dirOnly:  dirOnly,
			basename: basename,
			re:       re,
		})
	}
	return out
}

func compileIgnorePattern(pattern string) *regexp.Regexp {
	var b strings.Builder
	b.WriteByte('^')
	for i := 0; i < len(pattern); i++ {
		ch := pattern[i]
		switch ch {
		case '\\':
			if i+1 < len(pattern) {
				i++
				b.WriteString(regexp.QuoteMeta(string(pattern[i])))
			}
		case '*':
			if i+1 < len(pattern) && pattern[i+1] == '*' {
				i++
				if i+1 < len(pattern) && pattern[i+1] == '/' {
					i++
					b.WriteString("(?:.*/)?")
				} else {
					b.WriteString(".*")
				}
			} else {
				b.WriteString("[^/]*")
			}
		case '?':
			b.WriteString("[^/]")
		case '[':
			end := strings.IndexByte(pattern[i+1:], ']')
			if end > 0 {
				cls := pattern[i : i+end+2]
				if strings.HasPrefix(cls, "[!") {
					cls = "[^" + cls[2:]
				}
				b.WriteString(cls)
				i += end + 1
			} else {
				b.WriteString(`\[`)
			}
		case '.', '+', '^', '$', '(', ')', '|', '{', '}':
			b.WriteByte('\\')
			b.WriteByte(ch)
		default:
			b.WriteByte(ch)
		}
	}
	b.WriteByte('$')
	re, err := regexp.Compile(b.String())
	if err != nil {
		return nil
	}
	return re
}
