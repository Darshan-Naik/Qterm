package codenav

import (
	"regexp"
	"strings"
)

const ident = `[A-Za-z_$][\w$]*`

// quoted is a string literal on one line; its text is one of two groups.
const quoted = `(?:'([^'\n]+)'|"([^"\n]+)")`

// blockComments is what bundlers let sit before an import's path.
const blockComments = `(?:/\*[\s\S]*?\*/\s*)*`

var (
	// A call that defers loading: lazy(…), React.lazy(…), lazyWithRetry(…),
	// dynamic(…), loadable(…).
	lazyCallRe = regexp.MustCompile(`(?i)\b(?:lazy\w*|dynamic|loadable|defineAsyncComponent|asyncComponent)\s*\(`)
	// A function that returns an import(), as those calls take.
	importThunkRe   = regexp.MustCompile(`(?:async\s*)?\([^)]*\)\s*=>[\s\S]*?\bimport\s*\(|\bfunction\s*\([^)]*\)[\s\S]*?\bimport\s*\(`)
	importArrowRe   = regexp.MustCompile(`=>\s*import\s*\(`)
	dynamicImportRe = regexp.MustCompile(`\bimport\s*\(\s*` + blockComments + quoted)
	staticImportRe  = regexp.MustCompile(`(?:\bfrom\s*|\bimport\s*|\brequire\s*\(\s*)` + quoted)
	openImportRe    = regexp.MustCompile(`\bimport\s*\(\s*` + blockComments + `$`)
	quotedRe        = regexp.MustCompile(quoted)
	identRe         = regexp.MustCompile(`^` + ident)

	thenDestructureRe = regexp.MustCompile(`\.then\s*\(\s*(?:async\s*)?\(\s*\{\s*(` + ident + `)`)
	thenParamRe       = regexp.MustCompile(`\.then\s*\(\s*(?:async\s*)?(?:\(\s*(` + ident + `)\s*\)|(` + ident + `))\s*=>`)
	awaitedMemberRe   = regexp.MustCompile(`^\s*\)\s*\)\s*\.\s*(` + ident + `)`)
)

func isLazyText(text string) bool {
	return lazyCallRe.MatchString(text) || importArrowRe.MatchString(text)
}

// group is where the first matched one of the given groups is.
func group(m []int, groups ...int) (start, end int) {
	for _, g := range groups {
		if m[2*g] >= 0 {
			return m[2*g], m[2*g+1]
		}
	}
	return -1, -1
}

// importSpec is the path in an import, by its byte columns in a line.
type importSpec struct {
	path       string
	start, end int
	kind       ReferenceKind
	dynamic    bool
}

// importSpecs are the imports on a line. before is the few lines above it, for
// an import( whose path is on a line of its own.
func importSpecs(line, before string) []importSpec {
	var out []importSpec
	seen := map[int]bool{}
	add := func(start, end int, dynamic bool, context string) {
		if seen[start] {
			return
		}
		seen[start] = true
		kind := KindImport
		if dynamic && isLazyText(context) {
			kind = KindLazy
		}
		out = append(out, importSpec{path: line[start:end], start: start, end: end, kind: kind, dynamic: dynamic})
	}
	for _, m := range dynamicImportRe.FindAllStringSubmatchIndex(line, -1) {
		start, end := group(m, 1, 2)
		add(start, end, true, before+"\n"+line)
	}
	for _, m := range staticImportRe.FindAllStringSubmatchIndex(line, -1) {
		start, end := group(m, 1, 2)
		add(start, end, false, "")
	}
	if len(out) == 0 && openImportRe.MatchString(before) {
		if m := quotedRe.FindStringSubmatchIndex(line); m != nil {
			start, end := group(m, 1, 2)
			add(start, end, true, before)
		}
	}
	return out
}

// lazyWindow is how far past a binding its initializer is read.
const lazyWindow = 18

// lazyTarget is what a lazy wrapper loads: offsets of the import's path and,
// when it takes one export out of the module, of that export's name.
type lazyTarget struct {
	specifier string
	specAt    int
	export    string
	exportAt  int
}

// lazyTargetAt reads the binding whose name is at off for a deferred import:
//
//	const Foo = lazy(() => import("./Foo"))
//	const Foo = dynamic(() => import("./Foo"), { ssr: false })
//	const Foo = lazy(() => import("./Foo").then((m) => ({ default: m.Foo })))
//	const Foo = lazy(() => import("./Foo").then(({ Foo }) => ({ default: Foo })))
//	const Foo = lazy(async () => ({ default: (await import("./Foo")).Foo }))
func lazyTargetAt(src *source, off int) (lazyTarget, bool) {
	line, _ := src.place(off)
	limit := len(src.text)
	if line+lazyWindow < len(src.lines) {
		limit = src.lines[line+lazyWindow]
	}
	from, to, ok := initializer(src.text[off:limit])
	if !ok {
		return lazyTarget{}, false
	}
	chunk, base := src.text[off+from:off+to], off+from
	if !lazyCallRe.MatchString(chunk) && !importThunkRe.MatchString(chunk) {
		return lazyTarget{}, false
	}
	m := dynamicImportRe.FindStringSubmatchIndex(chunk)
	if m == nil {
		return lazyTarget{}, false
	}
	start, end := group(m, 1, 2)
	t := lazyTarget{specifier: chunk[start:end], specAt: base + start}
	rest := m[1]
	if s, e, ok := pickedExport(chunk[rest:]); ok {
		t.export, t.exportAt = chunk[rest+s:rest+e], base+rest+s
	}
	return t, true
}

// pickedExport finds the export taken from a module right after its import(),
// by offsets into after. The default export is not one: it is what is taken
// when nothing is.
func pickedExport(after string) (start, end int, ok bool) {
	named := func(s, e int) (int, int, bool) { return s, e, after[s:e] != "default" }
	if m := thenDestructureRe.FindStringSubmatchIndex(after); m != nil {
		if s, e, ok := named(m[2], m[3]); ok {
			return s, e, true
		}
	}
	if m := thenParamRe.FindStringSubmatchIndex(after); m != nil {
		ps, pe := group(m, 1, 2)
		member := regexp.MustCompile(`(?:^|[^\w$.])` + regexp.QuoteMeta(after[ps:pe]) + `\s*\.\s*(` + ident + `)`)
		if mm := member.FindStringSubmatchIndex(after[m[1]:]); mm != nil {
			if s, e, ok := named(m[1]+mm[2], m[1]+mm[3]); ok {
				return s, e, true
			}
		}
	}
	if m := awaitedMemberRe.FindStringSubmatchIndex(after); m != nil {
		return named(m[2], m[3])
	}
	return 0, 0, false
}

// initializer is the expression bound to the name text starts with (after
// "=", or ":" in an object), by its offsets. It ends with its own binding, so
// an import further down the file is never taken for it.
func initializer(text string) (from, to int, ok bool) {
	if m := defaultExprRe.FindString(text); m != "" {
		from = len(m)
	} else if name := identRe.FindString(text); name == "" {
		return 0, 0, false
	} else if from = assignment(text, len(name)); from < 0 {
		return 0, 0, false
	}
	depth, called := 0, false
	for i := from; i < len(text); i++ {
		if next := skipQuiet(text, i); next > i {
			i = next - 1
			continue
		}
		switch ch := text[i]; ch {
		case '<':
			// lazy<Props<A, B>>(…): its commas don't end the expression.
			if next := typeArguments(text, i); next > i {
				i = next - 1
			}
		case '(', '{', '[':
			depth++
			called = called || ch == '('
		case ')', '}', ']':
			if depth == 0 {
				return from, i, true
			}
			depth--
		case ';', ',':
			if depth == 0 {
				return from, i, true
			}
		case '\n':
			if depth > 0 {
				continue
			}
			ahead := strings.TrimLeft(text[i:], " \t\r\n")
			continued := ahead != "" && strings.ContainsRune(".)?", rune(ahead[0]))
			if (called && !continued) || (strings.TrimSpace(text[from:i]) != "" && statementRe.MatchString(ahead)) {
				return from, i, true
			}
		}
	}
	return from, len(text), true
}

// typeArguments is the offset past the <…> starting at i when a call follows
// it, or i when that "<" is something else.
func typeArguments(text string, i int) int {
	if i == 0 || !isWordByte(text[i-1]) {
		return i
	}
	depth := 0
	for j := i; j < len(text); j++ {
		switch text[j] {
		case '<':
			depth++
		case '>':
			if text[j-1] == '=' {
				continue
			}
			if depth--; depth == 0 {
				if strings.HasPrefix(strings.TrimLeft(text[j+1:], " \t"), "(") {
					return j + 1
				}
				return i
			}
		case ';':
			return i
		}
	}
	return i
}

var (
	// statementRe is the start of a new statement, where the last one had no
	// semicolon.
	statementRe = regexp.MustCompile(`^(?:const|let|var|function|class|export|import|type|interface|return|if)\b`)
	// defaultExprRe is a default export given a value rather than a name.
	defaultExprRe = regexp.MustCompile(`^(?:export\s+)?default\b`)
	// callAheadRe: what follows a ":" is a value, not a type.
	callAheadRe    = regexp.MustCompile(`^\s*(?:[A-Za-z_$][\w$.]*\s*[(<]|\([^)]*\)\s*=>|async\b)`)
	typedBindingRe = regexp.MustCompile(`^[^;{}\n]*?=(?:[^=>]|$)`)
)

// assignment is the offset right after the "=" (or an object's ":") that
// follows a name ending at i, past any type annotation. -1 when the name isn't
// being given a value.
func assignment(text string, i int) int {
	depth := 0
	for i < len(text) {
		if next := skipQuiet(text, i); next > i {
			i = next
			continue
		}
		ch := text[i]
		var after byte
		if i+1 < len(text) {
			after = text[i+1]
		}
		switch {
		case ch == '=' && after == '>':
			i++ // an arrow in a type, whose ">" closes nothing
		case ch == '<' || ch == '(' || ch == '{' || ch == '[':
			depth++
		case ch == '>' || ch == ')' || ch == '}' || ch == ']':
			if depth == 0 {
				return -1
			}
			depth--
		case depth > 0:
		case ch == '=':
			if after == '=' {
				return -1
			}
			return i + 1
		case ch == ':':
			rest := text[i+1:]
			if callAheadRe.MatchString(rest) || !typedBindingRe.MatchString(rest) {
				return i + 1
			}
		case ch == ';' || ch == ',' || ch == '\n':
			return -1
		}
		i++
	}
	return -1
}

// skipQuiet is the offset past the comment or string literal starting at i,
// or i when there is none.
func skipQuiet(text string, i int) int {
	switch ch := text[i]; {
	case ch == '/' && strings.HasPrefix(text[i:], "//"):
		if nl := strings.IndexByte(text[i:], '\n'); nl >= 0 {
			return i + nl
		}
		return len(text)
	case ch == '/' && strings.HasPrefix(text[i:], "/*"):
		if end := strings.Index(text[i+2:], "*/"); end >= 0 {
			return i + 2 + end + 2
		}
		return len(text)
	case ch == '\'' || ch == '"' || ch == '`':
		for j := i + 1; j < len(text); j++ {
			if text[j] == '\\' {
				j++
			} else if text[j] == ch {
				return j + 1
			}
		}
		return len(text)
	}
	return i
}
