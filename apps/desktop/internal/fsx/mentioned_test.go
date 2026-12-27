package fsx

import (
	"path/filepath"
	"testing"
)

func TestResolveMentioned(t *testing.T) {
	root := t.TempDir()
	t.Cleanup(func() { InvalidateFileCache(root) })
	for _, f := range []string{"src/components/Chart/index.tsx", "src/components/Table/index.tsx", "src/app.ts", "src/myapp.ts", "docs/app.md"} {
		writeFile(t, root, f, "x")
	}
	at := func(rel string) string {
		if rel == "" {
			return ""
		}
		return filepath.Join(root, filepath.FromSlash(rel))
	}
	cases := []struct{ path, want string }{
		{"src/app.ts", "src/app.ts"},
		{"Chart/index.tsx", "src/components/Chart/index.tsx"},
		{"./app.md", "docs/app.md"},
		{"app.ts", "src/app.ts"},     // not the end of "myapp.ts"
		{"index.tsx", ""},            // two of them
		{"/app.ts", ""},              // names one place only
		{"../components/app.ts", ""}, // likewise
		{"gone.ts", ""},
	}
	paths := make([]string, len(cases))
	for i, c := range cases {
		paths[i] = c.path
	}
	got := ResolveMentioned(root, func() string { return root }, paths)
	for i, c := range cases {
		if got[i] != at(c.want) {
			t.Errorf("%s: got %q, want %q", c.path, got[i], at(c.want))
		}
	}
	if got := ResolveMentioned(root, func() string { return "" }, []string{"app.ts"}); got[0] != "" {
		t.Fatalf("no root to look in: %q", got[0])
	}
}
