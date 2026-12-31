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

func TestInSaysTheLineADeclarationIsOn(t *testing.T) {
	got := map[string][2]int{}
	for _, s := range In("src/ledger.ts", "export type TOrder = {};\n\nexport const sum = 1;\n\n\n  class Ledger {}\n") {
		got[s.Name] = [2]int{s.Line, s.Col}
	}
	want := map[string][2]int{"TOrder": {1, 13}, "sum": {3, 14}, "Ledger": {6, 9}}
	for name, at := range want {
		if got[name] != at {
			t.Errorf("%s at %v, want %v", name, got[name], at)
		}
	}
	if len(In("notes.txt", "const a = 1")) != 0 {
		t.Error("a language it doesn't read")
	}
}
