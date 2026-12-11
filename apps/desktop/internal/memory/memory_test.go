package memory

import (
	"os"
	"path/filepath"
	"testing"
)

func TestOverviewAndWrite(t *testing.T) {
	home := t.TempDir()
	_ = os.MkdirAll(filepath.Join(home, ".claude"), 0o755)
	list := Overview(home, []string{"claude"})
	if len(list) != 1 || list[0].Exists {
		t.Fatalf("got %#v", list)
	}
	res := Write(home, "claude", "hello\n")
	if !res.OK {
		t.Fatal(res.Error)
	}
	text, err := Read(home, "claude")
	if err != nil || text != "hello\n" {
		t.Fatalf("got %q %v", text, err)
	}
}

func TestBotMemory(t *testing.T) {
	dir := t.TempDir()
	res := WriteBot(dir, "b1", "note")
	if !res.OK {
		t.Fatal(res.Error)
	}
	text, err := ReadBot(dir, "b1")
	if err != nil || text != "note\n" {
		t.Fatalf("got %q %v", text, err)
	}
}
