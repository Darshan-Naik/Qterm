package fsx

import (
	"encoding/base64"
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

func writeFile(t *testing.T, root, rel, content string) {
	t.Helper()
	abs := filepath.Join(root, filepath.FromSlash(rel))
	if err := os.MkdirAll(filepath.Dir(abs), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(abs, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
}

func TestRenameMovesIntoFolder(t *testing.T) {
	root := t.TempDir()
	writeFile(t, root, "a.txt", "a")
	writeFile(t, root, "dir/keep.txt", "k")
	res := Rename(root, "a.txt", "dir/a.txt")
	if !res.OK || res.Path != "dir/a.txt" {
		t.Fatalf("rename: %+v", res)
	}
	if _, err := os.Stat(filepath.Join(root, "dir", "a.txt")); err != nil {
		t.Fatal("moved file missing")
	}
}

func TestRenameNeverReplaces(t *testing.T) {
	root := t.TempDir()
	writeFile(t, root, "a.txt", "a")
	writeFile(t, root, "b.txt", "b")
	if res := Rename(root, "a.txt", "b.txt"); res.OK {
		t.Fatal("rename over an existing file should fail")
	}
	got, _ := os.ReadFile(filepath.Join(root, "b.txt"))
	if string(got) != "b" {
		t.Fatalf("b.txt was replaced: %q", got)
	}
}

func TestRenameRefusesFolderIntoItself(t *testing.T) {
	root := t.TempDir()
	writeFile(t, root, "dir/sub/x.txt", "x")
	if res := Rename(root, "dir", "dir/sub/dir"); res.OK {
		t.Fatal("moving a folder into itself should fail")
	}
}

func TestRenameRejectsEscape(t *testing.T) {
	root := t.TempDir()
	writeFile(t, root, "a.txt", "a")
	if res := Rename(root, "a.txt", "../a.txt"); res.OK {
		t.Fatal("rename outside the project should fail")
	}
}

func TestCopyDuplicatesWithFreeName(t *testing.T) {
	root := t.TempDir()
	writeFile(t, root, "src/app.ts", "x")
	res := Copy(root, "src/app.ts", "src", "")
	if !res.OK || res.Path != "src/app 2.ts" {
		t.Fatalf("copy: %+v", res)
	}
	res = Copy(root, "src", "src", "")
	if res.OK {
		t.Fatal("copying a folder into itself should fail")
	}
}

func TestImportExternalCopiesFilesAndFolders(t *testing.T) {
	root := t.TempDir()
	outside := t.TempDir()
	writeFile(t, outside, "photo.png", "png")
	writeFile(t, outside, "assets/a.txt", "a")
	writeFile(t, root, "in/.keep", "")

	res := ImportExternal(root, "in", filepath.Join(outside, "photo.png"))
	if !res.OK || res.Path != "in/photo.png" {
		t.Fatalf("import file: %+v", res)
	}
	res = ImportExternal(root, "in", filepath.Join(outside, "photo.png"))
	if !res.OK || res.Path != "in/photo 2.png" {
		t.Fatalf("second import should get a free name: %+v", res)
	}
	res = ImportExternal(root, "", filepath.Join(outside, "assets"))
	if !res.OK || res.Path != "assets" {
		t.Fatalf("import folder: %+v", res)
	}
	if _, err := os.Stat(filepath.Join(root, "assets", "a.txt")); err != nil {
		t.Fatal("folder contents not copied")
	}
	if res := ImportExternal(root, "", "relative/path"); res.OK {
		t.Fatal("relative source should be refused")
	}
}

func TestCopyKeepsSymlinksAsLinks(t *testing.T) {
	root := t.TempDir()
	writeFile(t, root, "dir/a.txt", "a")
	if err := os.Symlink("..", filepath.Join(root, "dir", "up")); err != nil {
		t.Skip("symlinks unavailable")
	}
	res := Copy(root, "dir", "", "dir-copy")
	if !res.OK {
		t.Fatalf("copy: %+v", res)
	}
	st, err := os.Lstat(filepath.Join(root, "dir-copy", "up"))
	if err != nil || st.Mode()&os.ModeSymlink == 0 {
		t.Fatal("symlink should be copied as a link")
	}
}

func TestResolveExisting(t *testing.T) {
	root := t.TempDir()
	writeFile(t, root, "src/app.ts", "x")
	got := ResolveExisting(root, []string{"src/app.ts", "missing.ts", filepath.Join(root, "src/app.ts"), "src"})
	want := filepath.Join(root, "src", "app.ts")
	if got[0] != want || got[1] != "" || got[2] != want || got[3] != "" {
		t.Fatalf("resolve: %#v", got)
	}
	if got := ResolveExisting("", []string{"src/app.ts"}); got[0] != "" {
		t.Fatalf("relative path without cwd should not resolve: %#v", got)
	}
}

func TestReadMedia(t *testing.T) {
	root := t.TempDir()
	writeFile(t, root, "img/logo.svg", "<svg/>")
	res := ReadMedia(root, "img/logo.svg")
	if res.Error != "" || res.Mime != "image/svg+xml" {
		t.Fatalf("read media: %+v", res)
	}
	raw, _ := base64.StdEncoding.DecodeString(res.Data)
	if string(raw) != "<svg/>" {
		t.Fatalf("data: %q", raw)
	}
	if res := ReadMedia(root, "../x.png"); res.Error == "" {
		t.Fatal("outside path should fail")
	}
}

func TestDeleteGoesToTheTrash(t *testing.T) {
	prev := moveToTrash
	t.Cleanup(func() { moveToTrash = prev })
	var trashed []string
	moveToTrash = func(abs string) error {
		trashed = append(trashed, abs)
		return nil
	}
	root := t.TempDir()
	writeFile(t, root, "dir/a.txt", "a")
	if res := Delete(root, "dir/a.txt"); !res.OK || res.Path != "dir/a.txt" {
		t.Fatalf("delete: %+v", res)
	}
	for _, rel := range []string{"", ".", "/", "dir/..", "../elsewhere"} {
		if res := Delete(root, rel); res.OK {
			t.Fatalf("deleted %q", rel)
		}
	}
	if len(trashed) != 1 || trashed[0] != filepath.Join(root, "dir", "a.txt") {
		t.Fatalf("trashed %v", trashed)
	}
}

func TestCreateDirRefusesAnExistingName(t *testing.T) {
	root := t.TempDir()
	writeFile(t, root, "dir/a.txt", "a")
	if res := CreateDir(root, "", "dir"); res.OK {
		t.Fatal("created a folder that was there")
	}
	if res := CreateDir(root, "dir", "sub"); !res.OK || res.Path != "dir/sub" {
		t.Fatalf("create: %+v", res)
	}
}

func TestListKeepsBuildFoldersThatAreNotIgnored(t *testing.T) {
	root := t.TempDir()
	writeFile(t, root, ".gitignore", "dist/\n")
	writeFile(t, root, "build/release.sh", "")
	writeFile(t, root, "dist/app.js", "")
	writeFile(t, root, "AGENTS.md", "")
	if err := os.Symlink("AGENTS.md", filepath.Join(root, "CLAUDE.md")); err != nil {
		t.Fatal(err)
	}
	want := []string{".gitignore", "AGENTS.md", "CLAUDE.md", "build/release.sh"}
	for name, got := range map[string][]string{
		"walk": walkProjectFiles(root, 100),
		"list": listProjectFiles(root, 100),
	} {
		if !reflect.DeepEqual(got, want) {
			t.Fatalf("%s: got %v", name, got)
		}
	}
}
