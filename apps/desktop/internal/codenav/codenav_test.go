package codenav

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

// project writes files into a new folder and returns it.
func project(t *testing.T, files map[string]string) string {
	t.Helper()
	root, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	for rel, body := range files {
		p := filepath.Join(root, filepath.FromSlash(rel))
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return root
}

// cursor takes the "|" out of text and returns its place.
func cursor(t *testing.T, text string) (clean string, line, column int) {
	t.Helper()
	at := strings.Index(text, "|")
	if at < 0 {
		t.Fatalf("no cursor in %q", text)
	}
	clean = text[:at] + text[at+1:]
	src := newSource(clean)
	target := src.target("", at)
	return clean, target.Line, target.Column
}

// show writes a target as "rel:line:column".
func show(root string, t *Target) string {
	if t == nil {
		return ""
	}
	rel, err := filepath.Rel(root, t.Path)
	if err != nil {
		rel = t.Path
	}
	return fmt.Sprintf("%s:%d:%d", filepath.ToSlash(rel), t.Line, t.Column)
}

func TestLazyTargetAt(t *testing.T) {
	cases := []struct{ name, text, specifier, export string }{
		{"lazy", `const |Panel = lazy(() => import("./Panel"));`, "./Panel", ""},
		{"namespaced, commented", `const |Panel = React.lazy(() => import(/* webpackChunkName: "p" */ './Panel'))`, "./Panel", ""},
		{"options after", `export const |Panel = dynamic(() => import('./Panel'), { ssr: false });`, "./Panel", ""},
		{"named, by parameter", `const |Panel = lazy(() => import("./p").then((m) => ({ default: m.Panel })));`, "./p", "Panel"},
		{"named, bare parameter", `const |Panel = loadable(() => import("./p").then(mod => mod.Panel));`, "./p", "Panel"},
		{"named, destructured", `const |Panel = lazy(() => import("./p").then(({ Panel }) => ({ default: Panel })));`, "./p", "Panel"},
		{"named, awaited", `const |Panel = lazy(async () => ({ default: (await import("./p")).Panel }));`, "./p", "Panel"},
		{"default spelled out", `const |Panel = lazy(() => import("./p").then((m) => ({ default: m.default })));`, "./p", ""},
		{"over several lines", "const |Panel = lazy(() =>\n  import(\n    \"./p\"\n  ).then((m) => ({\n    default: m.Panel,\n  })),\n);", "./p", "Panel"},
		{"typed", `const |Panel: LazyExoticComponent<FC<P>> = lazy(() => import("./p"));`, "./p", ""},
		{"type arguments with a comma", `const |Panel = lazy<Comp<A, B>>(() => import("./p"));`, "./p", ""},
		{"wrapped helper", `const |Panel = lazyWithRetry(() => import("./p"));`, "./p", ""},
		{"object entry", "const pages = {\n  |home: lazy(() => import(\"./Home\")),\n  about: lazy(() => import(\"./About\")),\n};", "./Home", ""},
		{"object entry that is a thunk", "const pages = { |home: () => import(\"./Home\"), about: 1 };", "./Home", ""},
		{"default export", `|export default lazy(() => import("./p"));`, "./p", ""},
		{"a component of its own", "const |Panel = () => <div />;\nconst Other = lazy(() => import(\"./Other\"));", "", ""},
		{"the binding before one", "const |size = 3\nconst Other = lazy(() => import(\"./Other\"))", "", ""},
		{"not a binding", `|lazy(() => import("./p"))`, "", ""},
		{"compared, not bound", `|kind === lazy(() => import("./p"))`, "", ""},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			text, line, column := cursor(t, tc.text)
			src := newSource(text)
			got, ok := lazyTargetAt(src, src.offset(line, column))
			if ok != (tc.specifier != "") || got.specifier != tc.specifier || got.export != tc.export {
				t.Fatalf("got %+v, %v", got, ok)
			}
			if ok && !strings.HasPrefix(text[got.specAt:], tc.specifier) {
				t.Fatalf("path is at %q", text[got.specAt:])
			}
			if tc.export != "" && !strings.HasPrefix(text[got.exportAt:], tc.export) {
				t.Fatalf("export is at %q", text[got.exportAt:])
			}
		})
	}
}

func TestFollowLazy(t *testing.T) {
	files := map[string]string{
		"App.tsx":    "const Panel = lazy(() => import('./Panel'));\nconst Tab = lazy(() => import('./tabs').then((m) => ({ default: m.Tab })));\nconst Deep = lazy(() => import('./Deep'));\nconst Lost = lazy(() => import('./gone'));\n",
		"Panel.tsx":  "import x from 'x';\n\nconst Panel = () => null;\nexport default memo(Panel);\n",
		"tabs.tsx":   "export const Other = 1;\nexport const Tab = () => null;\n",
		"Deep.tsx":   "export default lazy(() => import('./Panel'));\n",
		"unused.txt": "",
	}
	root := project(t, files)
	app := filepath.Join(root, "App.tsx")
	noServer := func(Target, *string) (Target, bool) { return Target{}, false }
	// Like tsserver: a module's path leads to its top, an export to its name.
	server := func(at Target, _ *string) (Target, bool) {
		src, _ := readSource(at.Path)
		switch rest := src.text[src.offset(at.Line, at.Column):]; {
		case strings.HasPrefix(rest, "./Panel"):
			return Target{Path: filepath.Join(root, "Panel.tsx"), Line: 1, Column: 1}, true
		case strings.HasPrefix(rest, "Tab"):
			return Target{Path: filepath.Join(root, "tabs.tsx"), Line: 2, Column: 14}, true
		}
		return Target{}, false
	}
	cases := []struct {
		line int
		want string
	}{{1, "Panel.tsx:3:7"}, {2, "tabs.tsx:2:14"}, {3, "Panel.tsx:3:7"}, {4, ""}}
	for name, define := range map[string]Definer{"with a server": server, "without one": noServer} {
		for _, tc := range cases {
			if got := show(root, FollowLazy(root, Target{Path: app, Line: tc.line, Column: 7}, nil, define)); got != tc.want {
				t.Errorf("%s, line %d: got %q, want %q", name, tc.line, got, tc.want)
			}
		}
	}
	// Unsaved text wins over the disk.
	edited := "\n\nconst Panel = lazy(() => import('./tabs').then((m) => m.Tab));"
	if got := show(root, FollowLazy(root, Target{Path: app, Line: 3, Column: 7}, &edited, noServer)); got != "tabs.tsx:2:14" {
		t.Errorf("unsaved: got %q", got)
	}
}

func TestResolveImport(t *testing.T) {
	root := project(t, map[string]string{
		"tsconfig.json":            `{ "references": [{ "path": "./tsconfig.app.json" }], }`,
		"tsconfig.app.json":        "{\n  // aliases\n  \"compilerOptions\": { \"paths\": { \"@/*\": [\"./src/*\"], \"config\": [\"./src/config.ts\"] } },\n}",
		"src/config.ts":            "export default { a: 1 };\n",
		"src/ui/index.ts":          "export { Card as Box } from './Card';\nexport * from './Button';\n",
		"src/ui/Card.tsx":          "\nexport function Card() {}\n",
		"src/ui/Button.tsx":        "const Button = 1;\nexport { Button };\n",
		"src/ui/Menu.tsx":          "import React from 'react';\nexport default class Menu {}\n",
		"packages/b/jsconfig.json": `{ "compilerOptions": { "baseUrl": "lib" } }`,
		"packages/b/lib/util.js":   "function run() {}\nmodule.exports = { run };\n",
	})
	cases := []struct{ name, file, text, want string }{
		{"default import, relative", "src/App.tsx", "import Menu from './ui/Menu';\n<|Menu />", "src/ui/Menu.tsx:2:22"},
		{"on the path itself", "src/App.tsx", "import Menu from './ui/|Menu';", "src/ui/Menu.tsx:2:22"},
		{"by the name it compiles to", "src/App.tsx", "import Menu from './ui/|Menu.js';", "src/ui/Menu.tsx:2:22"},
		{"after a side effect import", "src/App.tsx", "import './x.css'\nimport Menu from './ui/Menu'\n|Menu", "src/ui/Menu.tsx:2:22"},
		{"renamed through a barrel", "src/App.tsx", "import { type A, Box as Panel } from '@/ui';\n|Panel", "src/ui/Card.tsx:2:17"},
		{"through export *", "src/App.tsx", "import { Button } from '@/ui';\n|Button()", "src/ui/Button.tsx:1:7"},
		{"exact alias", "src/App.tsx", "import config from 'config';\n|config.a", "src/config.ts:1:1"},
		{"lazy", "src/App.tsx", "const Menu = lazy(() => import('@/ui/Menu'));\n<|Menu />", "src/ui/Menu.tsx:2:22"},
		{"baseUrl of its own package", "packages/b/main.js", "const { run: go } = require('util');\n|go()", "packages/b/lib/util.js:1:1"},
		{"declared in the file", "src/App.tsx", "const é = '😀', size = |Size;\ntype Size = 1;", "src/App.tsx:2:6"},
		{"already on its declaration", "src/App.tsx", "const |size = 1;", ""},
		{"a package", "src/App.tsx", "import { useState } from 'react';\n|useState()", ""},
		{"nothing there", "src/App.tsx", "a + | b", ""},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			text, line, column := cursor(t, tc.text)
			got := ResolveImport(root, filepath.Join(root, filepath.FromSlash(tc.file)), text, line, column)
			if show(root, got) != tc.want {
				t.Fatalf("got %q, want %q", show(root, got), tc.want)
			}
		})
	}
}

func TestFileReferences(t *testing.T) {
	root := project(t, map[string]string{
		"tsconfig.json":       `{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }`,
		"src/Panel.tsx":       "export default 1; // Panel './Panel'\n",
		"src/a.ts":            "import Panel from './Panel';\nconst s = 'Panel';\n",
		"src/b.ts":            "  const P = lazy(() => import('@/Panel'));\n",
		"src/c.ts":            "const P = lazy(\n  () =>\n    import(\n      './Panel.js'\n    ),\n);\n",
		"src/d.ts":            "void import('./Panel');\nimport other from './other/Panel';\n",
		"src/other/Panel.tsx": "",
		"src/ui/index.ts":     "",
		"src/e.ts":            "import { x } from './ui';\nimport { y } from '~/src/ui';\n",
	})
	refs := func(rel string, dynamicOnly bool) []string {
		out := []string{}
		for _, r := range FileReferences(context.Background(), root, rel, dynamicOnly) {
			out = append(out, fmt.Sprintf("%s:%d:%d-%d %s", r.Path, r.Line, r.Column, r.EndColumn, r.Kind))
		}
		return out
	}
	if got, want := refs("src/Panel.tsx", false), []string{
		"src/a.ts:1:20-27 import", "src/b.ts:1:32-39 lazy", "src/c.ts:4:8-18 lazy", "src/d.ts:1:14-21 import",
	}; !reflect.DeepEqual(got, want) {
		t.Fatalf("got %q", got)
	}
	if got, want := refs("src/Panel.tsx", true), []string{
		"src/b.ts:1:32-39 lazy", "src/c.ts:4:8-18 lazy", "src/d.ts:1:14-21 import",
	}; !reflect.DeepEqual(got, want) {
		t.Fatalf("dynamic only: got %q", got)
	}
	if got, want := refs("src/ui/index.ts", false), []string{"src/e.ts:1:20-24 import", "src/e.ts:2:20-28 import"}; !reflect.DeepEqual(got, want) {
		t.Fatalf("index: got %q", got)
	}
}

func TestSnippets(t *testing.T) {
	root := project(t, map[string]string{"a.ts": "one\n\t  two  \r\n" + strings.Repeat("é", 300) + "\n"})
	a := filepath.Join(root, "a.ts")
	got := Snippets([]LineRef{{a, 2}, {a, 3}, {a, 9}, {filepath.Join(root, "gone.ts"), 1}})
	if got[0] != (Snippet{Text: "two", Indent: 3}) || len([]rune(got[1].Text)) != snippetMax || got[2].Text != "" || got[3].Text != "" {
		t.Fatalf("got %+v", got)
	}
}

func TestColumnsCountUTF16(t *testing.T) {
	line := "a😀é|b"
	at := strings.Index(line, "b")
	if col := utf16Column(line, at); col != 6 || byteColumn(line, col) != at {
		t.Fatalf("column %d, back to %d, want %d", col, byteColumn(line, col), at)
	}
}

// Whatever is in a file, reading it must not fail.
func FuzzLazyTargetAt(f *testing.F) {
	for _, seed := range []string{"a = lazy(() => import('", "a: `", "default<", "a=/*", "a = b<c>(", "x\\"} {
		f.Add(seed)
	}
	f.Fuzz(func(t *testing.T, text string) {
		lazyTargetAt(newSource(text), 0)
		findBinding(text, "a")
		importSpecs(text, text)
	})
}
