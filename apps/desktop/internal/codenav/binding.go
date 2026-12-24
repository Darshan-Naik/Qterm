package codenav

import (
	"regexp"
	"strings"
)

// binding is what a name in a file stands for: an export of another module,
// "" meaning its default one (or the module as a whole).
type binding struct {
	specifier string
	export    string
}

var (
	importFromRe   = regexp.MustCompile(`\bimport\s*(?:type\s+)?([^'";()]*?)\s*\bfrom\s*` + quoted)
	defaultNamedRe = regexp.MustCompile(`^(` + ident + `)\s*(?:,|$)`)
	namespaceRe    = regexp.MustCompile(`\*\s*as\s+(` + ident + `)`)
	bracesRe       = regexp.MustCompile(`\{([\s\S]*?)\}`)
)

// findBinding looks for the import, require or lazy wrapper that gives a file
// its name.
func findBinding(text, name string) (binding, bool) {
	for _, m := range importFromRe.FindAllStringSubmatchIndex(text, -1) {
		clause := strings.TrimSpace(text[m[2]:m[3]])
		start, end := group(m, 2, 3)
		specifier := text[start:end]
		if d := defaultNamedRe.FindStringSubmatch(clause); d != nil && d[1] == name {
			return binding{specifier: specifier}, true
		}
		if ns := namespaceRe.FindStringSubmatch(clause); ns != nil && ns[1] == name {
			return binding{specifier: specifier}, true
		}
		if braces := bracesRe.FindStringSubmatch(clause); braces != nil {
			for _, item := range parseList(braces[1]) {
				if item.to != name {
					continue
				}
				if item.from == "default" {
					item.from = ""
				}
				return binding{specifier: specifier, export: item.from}, true
			}
		}
	}

	quotedName := regexp.QuoteMeta(name)
	declares := regexp.MustCompile(`\b(?:const|let|var)\s+(` + quotedName + `)(?:[^\w$]|$)`)
	src := newSource(text)
	for _, m := range declares.FindAllStringSubmatchIndex(text, -1) {
		if t, ok := lazyTargetAt(src, m[2]); ok {
			return binding{specifier: t.specifier, export: t.export}, true
		}
	}

	whole := regexp.MustCompile(`\b(?:const|let|var)\s+` + quotedName + `\s*=\s*require\s*\(\s*` + quoted)
	if m := whole.FindStringSubmatchIndex(text); m != nil {
		start, end := group(m, 1, 2)
		return binding{specifier: text[start:end]}, true
	}
	part := regexp.MustCompile(`\b(?:const|let|var)\s*\{([^}]*)\}\s*=\s*require\s*\(\s*` + quoted)
	for _, m := range part.FindAllStringSubmatchIndex(text, -1) {
		start, end := group(m, 2, 3)
		for item := range strings.SplitSeq(text[m[2]:m[3]], ",") {
			from, to, renamed := strings.Cut(item, ":")
			if !renamed {
				to = from
			}
			if strings.TrimSpace(to) == name {
				return binding{specifier: text[start:end], export: strings.TrimSpace(from)}, true
			}
		}
	}
	return binding{}, false
}
