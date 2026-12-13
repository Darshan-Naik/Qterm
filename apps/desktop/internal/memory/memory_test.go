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

func TestBotNotes(t *testing.T) {
	dir := t.TempDir()
	note, err := SaveBotNote(dir, "b1", "../Review Style Guide.md", "# Style Guide\n\nKeep diffs small.")
	if err != nil {
		t.Fatal(err)
	}
	if note.Name != "review-style-guide" || note.FirstLine != "Style Guide" {
		t.Fatalf("unexpected note: %+v", note)
	}
	list := ListBotNotes(dir, "b1")
	if len(list) != 1 || list[0].Name != "review-style-guide" {
		t.Fatalf("list: %+v", list)
	}
	body, err := ReadBotNote(dir, "b1", "review-style-guide")
	if err != nil || body != "# Style Guide\n\nKeep diffs small.\n" {
		t.Fatalf("read: %q %v", body, err)
	}
	if err := DeleteBotNote(dir, "b1", "review-style-guide"); err != nil {
		t.Fatal(err)
	}
	if len(ListBotNotes(dir, "b1")) != 0 {
		t.Fatal("expected empty after delete")
	}
	if err := DeleteBotNote(dir, "b1", "review-style-guide"); err == nil {
		t.Fatal("expected missing note error")
	}
}
