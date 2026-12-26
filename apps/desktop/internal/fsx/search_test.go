package fsx

import (
	"os"
	"os/exec"
	"path/filepath"
	"testing"
)

func writeSearchFixture(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()
	if err := os.MkdirAll(filepath.Join(dir, "pkg"), 0o755); err != nil {
		t.Fatal(err)
	}
	body := "package pkg\n\nfunc run() {\n\tfmt.Println(\"héllo (world)\")\n}\n"
	if err := os.WriteFile(filepath.Join(dir, "pkg", "main.go"), []byte(body), 0o644); err != nil {
		t.Fatal(err)
	}
	return dir
}

func checkLiteralSearch(t *testing.T, hits []SearchMatch) {
	t.Helper()
	if len(hits) != 1 {
		t.Fatalf("hits = %+v", hits)
	}
	h := hits[0]
	if h.Path != "pkg/main.go" || h.Line != 4 {
		t.Fatalf("hit = %+v", h)
	}
	if h.Snippet != `fmt.Println("héllo (world)")` {
		t.Fatalf("snippet = %q", h.Snippet)
	}
	// Column counts runes: tab, then `fmt.Println("hé` is 15 runes before "llo".
	if h.Column != 17 {
		t.Fatalf("column = %d", h.Column)
	}
}

func TestRipgrepSearchIsLiteral(t *testing.T) {
	if _, err := exec.LookPath("rg"); err != nil {
		t.Skip("rg not installed")
	}
	dir := writeSearchFixture(t)
	checkLiteralSearch(t, searchRipgrep(dir, "llo (world", SearchOptions{}))
}

func TestScanSearchIsLiteral(t *testing.T) {
	dir := writeSearchFixture(t)
	checkLiteralSearch(t, searchScan(dir, "llo (world", SearchOptions{}))
}

func TestScanSearchUnicodeAndSpecialGlobs(t *testing.T) {
	dir := t.TempDir()
	// U+0130 (İ) lowercases to two runes ('i' + U+0307) with different UTF-8 byte length.
	body := "prefix \u0130stanbul needle suffix\n"
	if err := os.WriteFile(filepath.Join(dir, "file[1].txt"), []byte(body), 0o644); err != nil {
		t.Fatal(err)
	}
	// Globs with unescaped regex metacharacters like '[' or '\' must never panic.
	hits := searchScan(dir, "NEEDLE", SearchOptions{
		Include: []string{"*.txt", "file[1].txt"},
		Exclude: []string{`bad\pattern[unclosed`},
	})
	if len(hits) != 1 || hits[0].Path != "file[1].txt" || hits[0].Line != 1 {
		t.Fatalf("unexpected hits: %+v", hits)
	}
}
