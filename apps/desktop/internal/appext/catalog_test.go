package appext

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"qterm/internal/repofiles"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func fakeCatalog(t *testing.T, files map[string]string) (*Catalog, *int32) {
	t.Helper()
	blobs := map[string]string{}
	var tree []map[string]any
	folders := map[string]bool{}
	for p, content := range files {
		sha := repofiles.BlobSha([]byte(content))
		blobs[sha] = content
		tree = append(tree, map[string]any{"path": p, "mode": "100644", "type": "blob", "sha": sha, "size": len(content)})
		top := strings.SplitN(p, "/", 2)[0]
		if !folders[top] {
			folders[top] = true
			tree = append(tree, map[string]any{"path": top, "mode": "040000", "type": "tree", "sha": strings.Repeat("a", 39) + string(rune('0'+len(folders)))})
		}
	}
	// A link must never be listed.
	tree = append(tree, map[string]any{"path": "demo/escape", "mode": "120000", "type": "blob", "sha": strings.Repeat("b", 40)})
	var treeCalls int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case strings.Contains(r.URL.Path, "/git/trees/"):
			atomic.AddInt32(&treeCalls, 1)
			if r.Header.Get("If-None-Match") == `"v1"` {
				w.WriteHeader(http.StatusNotModified)
				return
			}
			w.Header().Set("ETag", `"v1"`)
			_ = json.NewEncoder(w).Encode(map[string]any{"tree": tree})
		case strings.Contains(r.URL.Path, "/git/blobs/"):
			sha := r.URL.Path[strings.LastIndex(r.URL.Path, "/")+1:]
			content, ok := blobs[sha]
			if !ok {
				http.NotFound(w, r)
				return
			}
			_, _ = w.Write([]byte(content))
		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(srv.Close)
	c := NewCatalog()
	c.repo.API = srv.URL
	c.repo.Raw = ""
	c.repo.Token = func() string { return "" }
	return c, &treeCalls
}

func TestCatalogListsStagesAndServes(t *testing.T) {
	c, treeCalls := fakeCatalog(t, map[string]string{
		"demo/qterm-extension.json":   `{"manifestVersion":1,"id":"demo","name":"Demo","version":"1.0.0","screenshots":["shot.png"],"capabilities":[]}`,
		"demo/shot.png":               "PNGDATA",
		"demo/README.md":              "# Demo",
		"demo/sub/page.html":          "<p>hi</p>",
		"broken/qterm-extension.json": `{"manifestVersion":1}`,
	})
	list := c.List(false)
	if list.Error != "" || len(list.Entries) != 1 {
		t.Fatalf("list %+v", list)
	}
	e := list.Entries[0]
	if e.Folder != "demo" || !e.HasReadme || len(e.Screenshots) != 1 {
		t.Fatalf("entry %+v", e)
	}
	// Within 30s the last read answers.
	c.List(false)
	if atomic.LoadInt32(treeCalls) != 1 {
		t.Fatalf("tree read %d times", *treeCalls)
	}
	// A fresh read sends the ETag and reuses the body on 304.
	if again := c.List(true); len(again.Entries) != 1 || atomic.LoadInt32(treeCalls) != 2 {
		t.Fatalf("fresh read %+v calls %d", again, *treeCalls)
	}
	data, ctype, ok := c.Image(strings.TrimPrefix(e.Screenshots[0], CatalogImagePrefix))
	if !ok || string(data) != "PNGDATA" || ctype != "image/png" {
		t.Fatalf("image %q %q %v", data, ctype, ok)
	}
	if _, _, ok := c.Image(strings.Repeat("c", 40) + ".png"); ok {
		t.Fatal("served an image the catalog doesn't list")
	}
	if text, ok := c.Readme("demo"); !ok || text != "# Demo" {
		t.Fatalf("readme %q", text)
	}
	dataDir := t.TempDir()
	staged, sha, err := c.Stage(dataDir, "demo")
	if err != nil {
		t.Fatal(err)
	}
	defer staged.Discard()
	if sha != e.Sha {
		t.Fatalf("sha %s want %s", sha, e.Sha)
	}
	if b, err := os.ReadFile(filepath.Join(staged.Root, "sub", "page.html")); err != nil || string(b) != "<p>hi</p>" {
		t.Fatalf("staged file %q %v", b, err)
	}
	if _, err := os.Lstat(filepath.Join(staged.Root, "escape")); err == nil {
		t.Fatal("a link was downloaded")
	}
	if _, _, err := c.Stage(dataDir, "nope"); err == nil {
		t.Fatal("staged a folder that isn't in the catalog")
	}
}

func TestCatalogKeepsLastGoodOnError(t *testing.T) {
	c, _ := fakeCatalog(t, map[string]string{
		"demo/qterm-extension.json": `{"manifestVersion":1,"id":"demo","name":"Demo","version":"1.0.0","capabilities":[]}`,
	})
	if l := c.List(false); len(l.Entries) != 1 {
		t.Fatalf("list %+v", l)
	}
	c.repo.API = "http://127.0.0.1:1"
	c.lastAt = time.Time{}
	l := c.List(false)
	if l.Error == "" || len(l.Entries) != 1 {
		t.Fatalf("expected last good entries with an error, got %+v", l)
	}
}

func TestCatalogHasUpdate(t *testing.T) {
	e := CatalogEntry{Sha: "new", Manifest: Manifest{Version: "2"}}
	if !CatalogHasUpdate(e, Record{Source: Source{Kind: "catalog", Sha: "old"}}, "") {
		t.Fatal("catalog sha change is an update")
	}
	if CatalogHasUpdate(e, Record{Source: Source{Kind: "builtin"}}, "2") {
		t.Fatal("same builtin version is not an update")
	}
	if CatalogHasUpdate(e, Record{Source: Source{Kind: "zip"}}, "1") {
		t.Fatal("a zip install is not the catalog's")
	}
	off := false
	if AutoUpdates(Record{Source: Source{Kind: "catalog"}, AutoUpdate: &off}) {
		t.Fatal("switch off means no auto-update")
	}
}

func TestInstallURLFor(t *testing.T) {
	cases := map[string]string{
		"https://github.com/a/b":          "https://codeload.github.com/a/b/zip/HEAD",
		"https://github.com/a/b.git":      "https://codeload.github.com/a/b/zip/HEAD",
		"https://github.com/a/b/tree/dev": "https://codeload.github.com/a/b/zip/refs/heads/dev",
		"https://example.com/x.zip":       "https://example.com/x.zip",
	}
	for in, want := range cases {
		if got := InstallURLFor(in); got != want {
			t.Fatalf("%s → %s, want %s", in, got, want)
		}
	}
}

func TestValidateNamesMissingFiles(t *testing.T) {
	dir := t.TempDir()
	m := `{"manifestVersion":1,"id":"val","name":"Val","version":"1","main":"main.mjs","screenshots":["a.png"],"capabilities":[],
	"contributes":{"panels":[{"id":"p","title":"P","entry":"panel.html"}],"orbs":{"states":{"idle":"orb.png"}}}}`
	if err := os.WriteFile(filepath.Join(dir, ManifestFileName), []byte(m), 0o644); err != nil {
		t.Fatal(err)
	}
	_ = os.WriteFile(filepath.Join(dir, "main.mjs"), []byte(""), 0o644)
	_, err := Validate(dir)
	if err == nil {
		t.Fatal("expected missing files")
	}
	for _, want := range []string{"a.png", "panel.html", "orb.png"} {
		if !strings.Contains(err.Error(), want) {
			t.Fatalf("%v should name %s", err, want)
		}
	}
	if strings.Contains(err.Error(), "main.mjs") {
		t.Fatalf("%v names a file that is there", err)
	}
}
