package memory

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestBotFiles(t *testing.T) {
	data := t.TempDir()
	if got := ListBotFiles(data, "b1"); len(got.Files) != 0 || got.MemoryPath == "" {
		t.Fatalf("a bot with no folder yet: %+v", got)
	}
	WriteBot(data, "b1", "- likes tests")
	note, err := CreateBotFile(data, "b1", "Review Guide.md")
	if err != nil || note.Kind != BotFileNote || note.Name != "review-guide" || note.FirstLine != "Review Guide" {
		t.Fatalf("note %+v %v", note, err)
	}
	if _, err := CreateBotFile(data, "b1", "review guide"); err == nil {
		t.Fatal("the same note twice")
	}
	if f, err := CreateBotFile(data, "b1", "data/prs.csv"); err != nil || f.Kind != BotFileOther || f.RelPath != "data/prs.csv" {
		t.Fatalf("file %+v %v", f, err)
	}
	dir := BotDir(data, "b1")
	_ = os.WriteFile(filepath.Join(dir, ".secret"), []byte("x"), 0o644)
	_ = os.WriteFile(filepath.Join(dir, "blob.bin"), []byte("a\x00b"), 0o644)
	got := ListBotFiles(data, "b1")
	var names []string
	for _, f := range got.Files {
		names = append(names, f.Name)
		if f.Name == "blob.bin" && f.FirstLine != "" {
			t.Error("a binary file has no first line")
		}
	}
	if s := strings.Join(names, ","); s != "MEMORY.md,review-guide,blob.bin,data/prs.csv" {
		t.Fatalf("listed %s", s)
	}
	for _, bad := range []string{"../x.txt", "/etc/x.txt", ".env", "a/../../b.txt", "a/.git/x"} {
		if _, err := CreateBotFile(data, "b1", bad); err == nil {
			t.Errorf("made %q", bad)
		}
		if DeleteBotFile(data, "b1", bad) == nil {
			t.Errorf("deleted %q", bad)
		}
	}
	if DeleteBotFile(data, "b1", "MEMORY.md") == nil {
		t.Fatal("memory is cleared by editing it")
	}
	if err := DeleteBotFile(data, "b1", "notes/review-guide.md"); err != nil {
		t.Fatal(err)
	}
	if err := DeleteBotFile(data, "b1", "notes/review-guide.md"); err == nil {
		t.Fatal("already gone")
	}
}
