package memory

import (
	"path/filepath"
	"testing"

	"qterm/internal/fsx"
)

func TestOverviewAndWrite(t *testing.T) {
	path := filepath.Join(t.TempDir(), ".tool", "NOTES.md")
	pathOf := func(id string) string {
		if id == "a" {
			return path
		}
		return ""
	}
	if list := Overview([]string{"a", "none"}, pathOf); len(list) != 1 || list[0].Exists {
		t.Fatalf("got %#v", list)
	}
	if res := Write(path, "hello\n", ""); !res.OK {
		t.Fatal(res.Error)
	}
	if text, err := Read(path); err != nil || text.Text != "hello\n" {
		t.Fatalf("got %q %v", text, err)
	}
	if list := Overview([]string{"a"}, pathOf); !list[0].Exists {
		t.Fatalf("got %#v", list)
	}
	if _, err := Read(""); err == nil || Write("", "x", "").OK {
		t.Fatal("expected an error without a file")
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
	read, _ := ReadBotVersion(dir, "b1")
	WriteBot(dir, "b1", "what the bot wrote meanwhile")
	if res := WriteBotChecked(dir, "b1", "edited", read.Version); res.OK || res.Reason != fsx.ReasonChanged {
		t.Fatalf("saved over the bot's: %+v", res)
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
