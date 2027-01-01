//go:build !engine

package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestOnlyFolders(t *testing.T) {
	dir := t.TempDir()
	file := filepath.Join(dir, "a.txt")
	if err := os.WriteFile(file, nil, 0o600); err != nil {
		t.Fatal(err)
	}
	if !onlyFolders([]string{dir}) || onlyFolders([]string{dir, file}) || onlyFolders(nil) || onlyFolders([]string{dir + "/gone"}) {
		t.Fatal("only folders, and at least one")
	}
}
