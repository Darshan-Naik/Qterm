package fsx

import (
	"context"
	"reflect"
	"testing"
)

func TestLinesContaining(t *testing.T) {
	root := t.TempDir()
	writeTree(t, root, map[string]string{
		".gitignore":              "gen/\n",
		"src/a.ts":                "import { Card } from './Card';\r\nconst card = 1;\n",
		"src/b.ts":                "// Card\nCard();\n",
		"src/gen/c.ts":            "Card();\n",
		"node_modules/p/index.js": "Card();\n",
	})
	want := []LineHit{
		{Path: "src/a.ts", Line: 1, Text: "import { Card } from './Card';"},
		{Path: "src/b.ts", Line: 1, Text: "// Card"},
		{Path: "src/b.ts", Line: 2, Text: "Card();"},
	}
	if got := scanLines(context.Background(), root, "Card", 100); !reflect.DeepEqual(got, want) {
		t.Fatalf("scan: got %+v", got)
	}
	if ripgrepPath(root) == "" {
		t.Skip("no rg")
	}
	if got := LinesContaining(context.Background(), root, "Card", 100); !reflect.DeepEqual(got, want) {
		t.Fatalf("rg: got %+v", got)
	}
	if got := LinesContaining(context.Background(), root, "Card", 1); len(got) != 1 {
		t.Fatalf("limit: got %+v", got)
	}
}
