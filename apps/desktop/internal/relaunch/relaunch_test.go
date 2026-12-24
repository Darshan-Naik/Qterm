package relaunch

import (
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"testing"
	"time"
)

func TestNoteIsForOneLaunch(t *testing.T) {
	dir := t.TempDir()
	now := time.Now().Round(0)
	note := Note{
		At: now, Window: Behind, Tabs: json.RawMessage(`{"files":["a.go"]}`),
		Pages: []Page{{ProjectID: "p", URL: "https://example.com", Focused: true}},
	}
	if err := Leave(dir, note); err != nil {
		t.Fatal(err)
	}
	got := Take(dir, now.Add(time.Minute))
	if !got.At.Equal(note.At) || got.Window != Behind || string(got.Tabs) != string(note.Tabs) || !reflect.DeepEqual(got.Pages, note.Pages) {
		t.Fatalf("got %+v", got)
	}
	if again := Take(dir, now); !again.At.IsZero() {
		t.Fatalf("a second launch followed it: %+v", again)
	}
}

func TestStaleOrBrokenNotesAreIgnored(t *testing.T) {
	dir := t.TempDir()
	now := time.Now()
	_ = Leave(dir, Note{At: now.Add(-time.Hour), Window: Behind})
	if n := Take(dir, now); n.Window != "" {
		t.Fatalf("stale: %+v", n)
	}
	_ = os.WriteFile(filepath.Join(dir, fileName), []byte("{"), 0o600)
	if n := Take(dir, now); n.Window != "" {
		t.Fatalf("broken: %+v", n)
	}
	_ = Leave(dir, Note{At: now})
	Discard(dir)
	if n := Take(dir, now); !n.At.IsZero() {
		t.Fatalf("discarded: %+v", n)
	}
}
