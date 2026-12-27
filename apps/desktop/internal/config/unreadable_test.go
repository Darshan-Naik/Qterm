package config

import (
	"os"
	"path/filepath"
	"testing"
)

func TestLoadKeepsAFileItCannotRead(t *testing.T) {
	path := filepath.Join(t.TempDir(), "config.json")
	const cut = `{"theme":"dark","sessions":[{"id":"a"`
	if err := os.WriteFile(path, []byte(cut), 0o600); err != nil {
		t.Fatal(err)
	}
	s := NewTestStore(path)
	t.Cleanup(s.Close)
	if err := s.Load(); err == nil {
		t.Fatal("a file cut short loaded without an error")
	}
	if err := s.SaveNow(); err != nil {
		t.Fatal(err)
	}
	kept, err := os.ReadFile(filepath.Join(filepath.Dir(path), "config.unreadable.json"))
	if err != nil || string(kept) != cut {
		t.Fatalf("kept %q, %v", kept, err)
	}
}
