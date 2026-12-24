package codenav

import (
	"context"
	"path/filepath"
	"regexp"
	"strings"

	"qterm/internal/fsx"
)

// maxHits bounds the lines looked at for one file: a name like "utils" is on
// thousands that have nothing to do with it.
const maxHits = 4000

var importWordRe = regexp.MustCompile(`\b(?:import|from|require)\b`)

// moduleTarget is a file being looked for, under every name an import may
// call it by.
type moduleTarget struct {
	path  string // absolute
	noExt string
	dir   string // for an index file, the folder that stands for it
}

func newModuleTarget(path string) moduleTarget {
	t := moduleTarget{path: path, noExt: strings.TrimSuffix(path, filepath.Ext(path))}
	if filepath.Base(t.noExt) == "index" {
		t.dir = filepath.Dir(path)
	}
	return t
}

func (t moduleTarget) is(candidate string) bool {
	return candidate == t.path || candidate == t.noExt || (t.dir != "" && candidate == t.dir) ||
		withoutScriptExt(candidate) == t.noExt
}

// importedBy reports whether an import written in fromPath loads the target.
func (t moduleTarget) importedBy(fromPath, specifier string, configs *pathConfigs) bool {
	specifier = bareSpecifier(specifier)
	if specifier == "" {
		return false
	}
	if isRelative(specifier) {
		return t.is(filepath.Join(filepath.Dir(fromPath), filepath.FromSlash(specifier)))
	}
	for _, candidate := range configs.forFile(fromPath).candidates(specifier) {
		if t.is(candidate) {
			return true
		}
	}
	return t.aliasedAs(specifier)
}

var bundlerAliasRe = regexp.MustCompile(`^[@~][^/]*/`)

// aliasedAs guesses at an alias only the bundler knows ("@/a/b", "~/a/b"): the
// rest of it, when it is more than a bare name, ends the target's path.
func (t moduleTarget) aliasedAs(specifier string) bool {
	tail := specifier[len(bundlerAliasRe.FindString(specifier)):]
	if tail == specifier || !strings.Contains(tail, "/") {
		return false
	}
	tail = string(filepath.Separator) + filepath.FromSlash(tail)
	return strings.HasSuffix(t.noExt, tail) || strings.HasSuffix(t.path, tail) || (t.dir != "" && strings.HasSuffix(t.dir, tail))
}

// FileReferences is every import of a project file. With dynamicOnly, only the
// import() calls: the ones a language server leaves out when asked who uses
// a default export.
func FileReferences(ctx context.Context, projectPath, relPath string, dynamicOnly bool) []Reference {
	out := []Reference{}
	projectPath = filepath.Clean(projectPath)
	target := newModuleTarget(filepath.Join(projectPath, filepath.FromSlash(relPath)))
	needle := filepath.Base(target.noExt)
	if target.dir != "" {
		if target.dir == projectPath {
			return out
		}
		needle = filepath.Base(target.dir)
	}
	if len(needle) < 2 {
		return out
	}

	configs := newPathConfigs(projectPath)
	files := map[string]*source{}
	before := func(path string, line int) string {
		src, seen := files[path]
		if !seen {
			src, _ = readSource(path)
			files[path] = src
		}
		if src == nil {
			return ""
		}
		return src.before(line - 1)
	}
	for _, hit := range fsx.LinesContaining(ctx, projectPath, needle, maxHits) {
		path := filepath.Join(projectPath, filepath.FromSlash(hit.Path))
		if path == target.path || !quotedRe.MatchString(hit.Text) {
			continue
		}
		// The lines above matter when the import( is on one of them, or the
		// call that makes it lazy is.
		above := ""
		if !importWordRe.MatchString(hit.Text) || (dynamicImportRe.MatchString(hit.Text) && !isLazyText(hit.Text)) {
			above = before(path, hit.Line)
		}
		for _, spec := range importSpecs(hit.Text, above) {
			if (dynamicOnly && !spec.dynamic) || !target.importedBy(path, spec.path, configs) {
				continue
			}
			out = append(out, Reference{
				Path:      hit.Path,
				Line:      hit.Line,
				Column:    utf16Column(hit.Text, spec.start),
				EndColumn: utf16Column(hit.Text, spec.end),
				Kind:      spec.kind,
				Snippet:   snippetOf(hit.Text),
			})
		}
	}
	return out
}
