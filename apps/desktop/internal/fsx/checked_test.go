package fsx

import (
	"os"
	"path/filepath"
	"testing"
)

func TestWriteChecked(t *testing.T) {
	put := func(t *testing.T, path, text string) {
		t.Helper()
		if err := os.WriteFile(path, []byte(text), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	holds := func(t *testing.T, path, want string) {
		t.Helper()
		if got, _ := os.ReadFile(path); string(got) != want {
			t.Fatalf("on disk %q, want %q", got, want)
		}
	}
	version := func(text string) string { return VersionOf([]byte(text)) }

	t.Run("writes over the version the text was made from", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "a.txt")
		put(t, path, "one")
		if res := WriteChecked(path, "two", version("one")); !res.OK || res.Version != version("two") || res.Size != 3 {
			t.Fatalf("%+v", res)
		}
		holds(t, path, "two")
	})
	t.Run("refuses when someone else wrote it meanwhile", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "a.txt")
		put(t, path, "theirs")
		if res := WriteChecked(path, "mine", version("one")); res.OK || res.Reason != ReasonChanged {
			t.Fatalf("%+v", res)
		}
		holds(t, path, "theirs")
	})
	t.Run("brings a deleted file and its folder back only when told it is gone", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "gone", "a.txt")
		if res := WriteChecked(path, "mine", version("one")); res.OK || res.Reason != ReasonMissing {
			t.Fatalf("%+v", res)
		}
		if res := WriteChecked(path, "mine", ""); !res.OK {
			t.Fatalf("%+v", res)
		}
		holds(t, path, "mine")
	})
	t.Run("knows an empty file from a missing one", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "a.txt")
		put(t, path, "")
		if res := WriteChecked(path, "typed", ""); res.OK || res.Reason != ReasonChanged {
			t.Fatalf("%+v", res)
		}
		if res := WriteChecked(path, "typed", version("")); !res.OK {
			t.Fatalf("%+v", res)
		}
	})
	t.Run("is content with the same text already there", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "a.txt")
		put(t, path, "same")
		if res := WriteChecked(path, "same", version("one")); !res.OK {
			t.Fatalf("%+v", res)
		}
	})
	t.Run("keeps a link a link", func(t *testing.T) {
		dir := t.TempDir()
		target, link := filepath.Join(dir, "a.txt"), filepath.Join(dir, "b.txt")
		put(t, target, "one")
		if err := os.Symlink(target, link); err != nil {
			t.Skip(err)
		}
		if res := WriteChecked(link, "two", version("one")); !res.OK {
			t.Fatalf("%+v", res)
		}
		holds(t, target, "two")
	})
}

func TestReadsSayTheirVersion(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "a.txt"), []byte("one"), 0o644); err != nil {
		t.Fatal(err)
	}
	if r := ReadFile(dir, "a.txt"); r.Version != VersionOf([]byte("one")) || r.Missing {
		t.Fatalf("%+v", r)
	}
	if r := ReadFile(dir, "b.txt"); r.Kind != "error" || !r.Missing {
		t.Fatalf("a file that isn't there: %+v", r)
	}
	// Under what is a file now, as when a folder was replaced by one.
	if r := ReadAbsolute(filepath.Join(dir, "a.txt", "c.txt")); !r.Missing {
		t.Fatalf("a file under a file: %+v", r)
	}
	if r, err := ReadText(filepath.Join(dir, "b.txt")); err != nil || r.Version != "" {
		t.Fatalf("%+v %v", r, err)
	}
}
