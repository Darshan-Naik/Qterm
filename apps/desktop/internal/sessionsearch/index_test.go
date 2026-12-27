package sessionsearch

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func said(talk Talk) func() (Talk, error) { return func() (Talk, error) { return talk, nil } }

func unread(t *testing.T) func() (Talk, error) {
	return func() (Talk, error) {
		t.Helper()
		t.Error("read again")
		return Talk{}, nil
	}
}

func ids(hits []Hit) string {
	out := make([]string, len(hits))
	for i, h := range hits {
		out[i] = h.SessionID + ":" + string(h.Source)
	}
	return strings.Join(out, " ")
}

func TestSearchOrder(t *testing.T) {
	x := New(t.TempDir())
	x.Update(Doc{SessionID: "asked"}, false, said(Talk{Prompts: []string{"fix the billing page"}, Replies: []string{"billing is fixed"}}))
	x.Update(Doc{SessionID: "answered"}, false, said(Talk{Prompts: []string{"what next"}, Replies: []string{"the billing page"}}))
	x.Update(Doc{SessionID: "asked-later"}, false, said(Talk{Prompts: []string{"billing again"}}))
	sessions := []Session{
		{ID: "answered", Name: "One", At: 9}, {ID: "asked", Name: "Two", At: 1}, {ID: "asked-later", Name: "Three", At: 5},
		{ID: "named", Name: "Billing", At: 0}, {ID: "other", Name: "Other", At: 9},
	}
	if got := ids(x.Search("billing", sessions)); got != "named:title asked-later:prompt asked:prompt answered:reply" {
		t.Fatalf("got %s", got)
	}
	// A typo is forgiven in names and prompts, not in replies.
	if got := ids(x.Search("biling", sessions)); got != "named:title asked-later:prompt asked:prompt" {
		t.Fatalf("got %s", got)
	}
	if got := x.Search("  ", sessions); got == nil || len(got) != 0 {
		t.Fatalf("got %v", got)
	}
}

func TestUpdateReadsOnlyWhatMoved(t *testing.T) {
	dir := t.TempDir()
	doc := Doc{SessionID: "s", Conversation: "c1", Moved: "1"}
	x := New(dir)
	if !x.Update(doc, false, said(Talk{Prompts: []string{"first"}})) {
		t.Fatal("nothing changed")
	}
	x.Update(doc, false, unread(t))
	x.Update(doc, true, said(Talk{Prompts: []string{"forced"}}))
	if !x.Says(doc, "FORCED") || x.Says(doc, "first") {
		t.Fatal("not read again")
	}

	// After a restart it comes from disk.
	x = New(dir)
	x.Update(doc, false, unread(t))
	if !x.Says(doc, "forced") {
		t.Fatal("not loaded")
	}
	moved := doc
	moved.Moved = "2"
	if x.Says(moved, "forced") {
		t.Fatal("answered for a conversation that moved on")
	}
	info, err := os.Stat(filepath.Join(dir, "s.json"))
	if err != nil || info.Mode().Perm() != 0o600 {
		t.Fatalf("%v %v", info, err)
	}
}

func TestUpdateThatFails(t *testing.T) {
	x := New(t.TempDir())
	doc := Doc{SessionID: "s", Conversation: "c1", Moved: "1"}
	x.Update(doc, false, said(Talk{Prompts: []string{"kept"}}))
	fail := func() (Talk, error) { return Talk{}, errors.New("no") }

	doc.Moved = "2"
	x.Update(doc, false, func() (Talk, error) { return Talk{}, ErrLater })
	x.Update(doc, false, fail)
	x.Update(doc, false, unread(t))
	if !x.Says(doc, "kept") {
		t.Fatal("lost what was known")
	}
	// Another conversation in the same session: what was said before isn't in it.
	doc.Conversation = "c2"
	x.Update(doc, false, fail)
	if x.Says(doc, "kept") {
		t.Fatal("kept the last conversation")
	}
}

func TestIndexIsBounded(t *testing.T) {
	x := New(t.TempDir())
	long := strings.Repeat("é", maxMessage) // nothing to lower, so held once
	many := make([]string, 2*maxSide/maxMessage)
	for i := range many {
		many[i] = long
	}
	many[0], many[len(many)-1] = "oldest", "newest"
	doc := Doc{SessionID: "s"}
	x.Update(doc, false, said(Talk{Replies: many}))
	if size := x.Size("s"); size > maxSide+maxMessage {
		t.Fatalf("holds %d", size)
	}
	if x.Says(doc, "oldest") || !x.Says(doc, "newest") {
		t.Fatal("kept the wrong end")
	}
}

func TestForgetAndKeep(t *testing.T) {
	dir := t.TempDir()
	x := New(dir)
	for _, id := range []string{"a", "b", "c"} {
		x.Update(Doc{SessionID: id}, false, said(Talk{Prompts: []string{"hello"}}))
	}
	x.Forget("a")
	x.Keep(map[string]bool{"b": true, "c": false})
	files, _ := os.ReadDir(dir)
	if len(files) != 1 || files[0].Name() != "b.json" || x.Size("c") != 0 || x.Size("b") == 0 {
		t.Fatalf("left %v", files)
	}
}
