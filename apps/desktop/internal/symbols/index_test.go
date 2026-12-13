package symbols

import (
	"os"
	"path/filepath"
	"testing"
)

func TestListGoSymbols(t *testing.T) {
	root := t.TempDir()
	src := filepath.Join(root, "hello.go")
	if err := os.WriteFile(src, []byte("package main\n\nfunc Hello() {}\n\ntype Box struct{}\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	syms := List(root)
	names := map[string]Kind{}
	for _, s := range syms {
		names[s.Name] = s.Kind
	}
	if names["Hello"] != KindFunction {
		t.Fatalf("Hello: %+v", names)
	}
	if names["Box"] != KindType {
		t.Fatalf("Box: %+v", names)
	}
}
