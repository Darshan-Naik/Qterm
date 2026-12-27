package promptstash

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestStash(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "stash")
	s := New(dir)
	if got := s.List(); len(got) != 0 {
		t.Fatalf("starts with %v", got)
	}
	if s.Add(Draft{Text: "  \n"}, "") == nil {
		t.Fatal("stashed nothing")
	}
	pic := Attachment{Name: "shot.png", MediaType: "image/png", Data: "eA=="}
	if err := s.Add(Draft{Text: "first"}, "p1"); err != nil {
		t.Fatal(err)
	}
	if err := s.Add(Draft{Text: "second", Attachments: []Attachment{pic}}, ""); err != nil {
		t.Fatal(err)
	}

	// As the next launch finds it.
	s = New(dir)
	list := s.List()
	if len(list) != 2 || list[1].ProjectID != "p1" {
		t.Fatalf("got %+v", list)
	}
	var withPic Prompt
	for _, p := range list {
		if p.Text == "second" {
			withPic = p
		}
	}
	if len(withPic.Attachments) != 1 || withPic.Attachments[0] != "shot.png" {
		t.Fatalf("got %+v", withPic)
	}
	draft, err := s.Take(withPic.ID)
	if err != nil || draft == nil || draft.Text != "second" || len(draft.Attachments) != 1 || draft.Attachments[0] != pic {
		t.Fatalf("took %+v, %v", draft, err)
	}
	if again, _ := s.Take(withPic.ID); again != nil {
		t.Fatal("taken twice")
	}
	if err := s.Remove(s.List()[0].ID); err != nil {
		t.Fatal(err)
	}
	if left, _ := os.ReadDir(dir); len(left) != 0 {
		t.Fatalf("left behind: %v", left)
	}
}

func TestStashIsPrivateAndSkipsStrangers(t *testing.T) {
	dir := t.TempDir()
	s := New(dir)
	if err := s.Add(Draft{Text: "secret"}, ""); err != nil {
		t.Fatal(err)
	}
	info, err := os.Stat(filepath.Join(dir, s.List()[0].ID+promptExt))
	if err != nil || info.Mode().Perm() != fileMode {
		t.Fatalf("mode %v, %v", info.Mode(), err)
	}
	for name, body := range map[string]string{"broken.json": "{", "other.json": `{"id":"../../x","text":"no"}`} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(body), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	if got := New(dir).List(); len(got) != 1 || got[0].Text != "secret" {
		t.Fatalf("got %+v", got)
	}
}

func TestStashIsBounded(t *testing.T) {
	s := New(t.TempDir())
	for range Max {
		if err := s.Add(Draft{Text: "x"}, ""); err != nil {
			t.Fatal(err)
		}
	}
	if err := s.Add(Draft{Text: "one more"}, ""); err == nil || !strings.Contains(err.Error(), "100") {
		t.Fatalf("got %v", err)
	}
}
