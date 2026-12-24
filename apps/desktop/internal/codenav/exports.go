package codenav

import (
	"regexp"
	"strings"
)

// declaration matches the start of a line that declares a name, up to where
// the name goes.
const declaration = `(?:declare\s+)?(?:(?:const|let|var)\s+|(?:async\s+)?function\s*\*?\s*|(?:abstract\s+)?class\s+|interface\s+|type\s+|(?:const\s+)?enum\s+)`

var (
	defaultDeclRe = regexp.MustCompile(`(?m)^[ \t]*export\s+default\s+(?:async\s+)?(?:abstract\s+)?(?:function\s*\*?|class)\s+(` + ident + `)`)
	defaultNameRe = regexp.MustCompile(`(?m)^[ \t]*export\s+default\s+(?:(?:React\.)?(?:memo|forwardRef|observer)\s*\(\s*)*(` + ident + `)\s*\)*\s*;?\s*$`)
	defaultAnyRe  = regexp.MustCompile(`(?m)^[ \t]*(export\s+default\b)`)
	// export { a, b as c } and the same with a from.
	exportListRe = regexp.MustCompile(`(?m)^[ \t]*export\s+(?:type\s+)?\{([^}]*)\}(?:\s*from\s*` + quoted + `)?`)
	exportStarRe = regexp.MustCompile(`(?m)^[ \t]*export\s+\*\s+from\s*` + quoted)
)

// declared is where a line of the file declares name, by offset. Only
// exported declarations count when exported is set. -1 when none does.
func declared(src *source, name string, exported bool) int {
	prefix := `(?:export\s+(?:default\s+)?)?`
	if exported {
		prefix = `export\s+`
	}
	re := regexp.MustCompile(`(?m)^[ \t]*` + prefix + declaration + `(` + regexp.QuoteMeta(name) + `)(?:[^\w$]|$)`)
	if m := re.FindStringSubmatchIndex(src.text); m != nil {
		return m[2]
	}
	return -1
}

// listed is one name in an { a, b as c } list: what it is called on the side
// it comes from, and on the side it goes to.
type listed struct{ from, to string }

func parseList(body string) []listed {
	var out []listed
	for part := range strings.SplitSeq(body, ",") {
		fields := strings.Fields(part)
		if len(fields) > 1 && fields[0] == "type" && fields[1] != "as" {
			fields = fields[1:]
		}
		switch {
		case len(fields) == 1:
			out = append(out, listed{fields[0], fields[0]})
		case len(fields) == 3 && fields[1] == "as":
			out = append(out, listed{fields[0], fields[2]})
		}
	}
	return out
}

// exportHops bounds how many re-exporting files (barrels) are followed.
const exportHops = 5

// exportTarget is where the module at path declares an export: name, or the
// default one when name is "". Re-exports are followed to the file that really
// has it. A module whose export isn't found is still an answer: its top.
func (c *pathConfigs) exportTarget(path, name string) *Target {
	if t := c.findExport(path, name, exportHops); t != nil {
		return t
	}
	if name != "" {
		if t := c.findExport(path, "", 1); t != nil {
			return t
		}
	}
	return &Target{Path: path, Line: 1, Column: 1}
}

func (c *pathConfigs) findExport(path, name string, hops int) *Target {
	if hops <= 0 {
		return nil
	}
	src, ok := readSource(path)
	if !ok {
		return nil
	}
	if name == "" || name == "default" {
		name = "default"
		if m := defaultDeclRe.FindStringSubmatchIndex(src.text); m != nil {
			return src.target(path, m[2])
		}
		if m := defaultNameRe.FindStringSubmatchIndex(src.text); m != nil {
			if t := c.findLocal(src, path, src.text[m[2]:m[3]], hops); t != nil {
				return t
			}
		}
	} else if off := declared(src, name, true); off >= 0 {
		return src.target(path, off)
	}
	for _, m := range exportListRe.FindAllStringSubmatchIndex(src.text, -1) {
		for _, item := range parseList(src.text[m[2]:m[3]]) {
			if item.to != name {
				continue
			}
			start, end := group(m, 2, 3)
			if start < 0 {
				if t := c.findLocal(src, path, item.from, hops); t != nil {
					return t
				}
				continue
			}
			if next := c.resolve(path, src.text[start:end]); next != "" {
				return c.findExport(next, item.from, hops-1)
			}
		}
	}
	if name == "default" {
		if m := defaultAnyRe.FindStringSubmatchIndex(src.text); m != nil {
			return src.target(path, m[2])
		}
		return nil
	}
	for _, m := range exportStarRe.FindAllStringSubmatchIndex(src.text, -1) {
		start, end := group(m, 1, 2)
		if next := c.resolve(path, src.text[start:end]); next != "" {
			if t := c.findExport(next, name, hops-1); t != nil {
				return t
			}
		}
	}
	return nil
}

// findLocal is where a name a file exports comes from: declared there, or
// imported only to be passed on.
func (c *pathConfigs) findLocal(src *source, path, name string, hops int) *Target {
	if off := declared(src, name, false); off >= 0 {
		return src.target(path, off)
	}
	if b, ok := findBinding(src.text, name); ok {
		if next := c.resolve(path, b.specifier); next != "" {
			return c.findExport(next, b.export, hops-1)
		}
	}
	return nil
}
