package doodles

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func at(text string) time.Time {
	t, ok := parseTime(text)
	if !ok {
		panic(text)
	}
	return t
}

// folderOf writes files into a checkout-shaped folder and returns its doodles.
func folderOf(t *testing.T, files map[string]string) string {
	t.Helper()
	dir := filepath.Join(t.TempDir(), "apps", "doodles")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	for name, content := range files {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return dir
}

func serviceAt(t *testing.T, dir, now string) (*Service, *[]*Doodle) {
	t.Helper()
	var told []*Doodle
	s := New(Options{
		DataDir:  t.TempDir(),
		Dir:      dir,
		Name:     func() string { return "Ada Lovelace" },
		OnChange: func(d *Doodle) { told = append(told, d) },
	})
	s.now = func() time.Time { return at(now) }
	return s, &told
}

const index = `[
	{"id":"long","headline":"Hello, {{firstName}}","from":"2030-01-01T00:00","until":"2030-01-10T00:00"},
	{"id":"short","from":"2030-01-03T00:00","until":"2030-01-04T00:00"},
	{"id":"later","from":"2030-03-01T00:00","until":"2030-03-02T00:00"},
	{"id":"Bad Id","from":"2030-01-01T00:00","until":"2030-01-10T00:00"},
	{"id":"backwards","from":"2030-01-09T00:00","until":"2030-01-01T00:00"}
]`

func TestTheOneThatStartedLastIsShown(t *testing.T) {
	dir := folderOf(t, map[string]string{
		"index.json": index, "long.html": "<p>long</p>", "short.html": "<p>short</p>", "later.html": "<p>later</p>",
	})
	s, told := serviceAt(t, dir, "2030-01-02T12:00")
	if s.Current() != nil {
		t.Fatal("nothing has been read yet")
	}
	s.look()
	d := s.Current()
	if d == nil || d.ID != "long" || d.Headline != "Hello, Ada" {
		t.Fatalf("got %+v", d)
	}
	if _, ok := s.kept.Pages["later"]; ok {
		t.Fatal("fetched a page months ahead of its time")
	}
	s.look()
	if len(*told) != 1 {
		t.Fatalf("told %d times of one change", len(*told))
	}
	s.now = func() time.Time { return at("2030-01-03T00:00") }
	s.tell()
	if d := s.Current(); d == nil || d.ID != "short" {
		t.Fatalf("on the dot: %+v", d)
	}
	s.now = func() time.Time { return at("2030-01-04T00:00") }
	s.tell()
	if d := s.Current(); d == nil || d.ID != "long" {
		t.Fatalf("the one before comes back: %+v", d)
	}
	s.now = func() time.Time { return at("2030-01-10T00:00") }
	s.tell()
	if last := (*told)[len(*told)-1]; last != nil || len(*told) != 4 {
		t.Fatalf("told %d, last %+v", len(*told), last)
	}
}

func TestStaysUpWhenItCannotBeRead(t *testing.T) {
	dir := folderOf(t, map[string]string{"index.json": index, "long.html": "<p>long</p>"})
	s, _ := serviceAt(t, dir, "2030-01-02T12:00")
	s.look()
	if err := os.WriteFile(filepath.Join(dir, "index.json"), []byte("{"), 0o644); err != nil {
		t.Fatal(err)
	}
	s.look()
	if s.Current() == nil {
		t.Fatal("a broken index took it down")
	}
	// A later launch opens on it.
	again := New(s.opts)
	again.now = s.now
	if d := again.Current(); d == nil || d.ID != "long" {
		t.Fatalf("after a restart: %+v", d)
	}
}

func TestPreviewStandsInAndEnds(t *testing.T) {
	s, told := serviceAt(t, folderOf(t, nil), "2030-01-02T12:00")
	if err := s.Preview("<p>try</p>", "Hi {{name}}"); err != nil {
		t.Fatal(err)
	}
	d := s.Current()
	if d == nil || !d.Preview || d.Headline != "Hi Ada Lovelace" || !strings.Contains(s.Page(d.Rev, Look{}), "<p>try</p>") {
		t.Fatalf("got %+v", d)
	}
	s.EndPreview()
	if s.Current() != nil || s.Page(d.Rev, Look{}) != "" || len(*told) != 2 {
		t.Fatalf("still out after it ended, told %d", len(*told))
	}
	if s.Preview(strings.Repeat("x", MaxPageBytes+1), "") == nil {
		t.Fatal("took a page over the limit")
	}
}

func TestPageKeepsNamesInert(t *testing.T) {
	name := `Eve</script><b>'"` + "`${x}`"
	got := buildPage(`<h1>{{ name }}</h1><script>say('{{name}}')</script>{{other}}`, name, Look{Dark: true}, at("2030-01-02T09:05"))
	if strings.Contains(got, "<b>") || strings.Count(got, "</script>") != 2 {
		t.Fatalf("a name broke out: %s", got)
	}
	if !strings.Contains(got, `"dark":true`) || !strings.Contains(got, "{{other}}") {
		t.Fatalf("page: %s", got)
	}
	if strings.Index(got, "Content-Security-Policy") > strings.Index(got, "<script") {
		t.Fatal("a script runs ahead of the policy")
	}
}

func TestWords(t *testing.T) {
	words := wordsFor("", at("2030-01-02T15:07"))
	for text, want := range map[string]string{
		"Hi {{firstName}}": "Hi there", "{{greeting}}": "Good afternoon",
		"{{time}}": "3:07 PM", "{{date}}": "2 January", "{{day}}": "Wednesday",
	} {
		if got := fillText(text, words); got != want {
			t.Errorf("%s: %q, want %q", text, got, want)
		}
	}
}

func TestDirAbove(t *testing.T) {
	dir := folderOf(t, map[string]string{"README.md": "guide"})
	root := filepath.Dir(filepath.Dir(dir))
	if got := DirAbove(filepath.Join(root, "apps", "desktop")); got != dir {
		t.Fatalf("got %q", got)
	}
	if DirAbove(t.TempDir()) != "" || DirAbove("") != "" {
		t.Fatal("found one outside a checkout")
	}
}
