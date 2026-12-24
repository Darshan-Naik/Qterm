package core

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestMergePATHDedupesAndKeepsOrder(t *testing.T) {
	got := mergePATH("/a:/b", "/b:/c", "/a", "/d")
	want := strings.Join([]string{"/a", "/b", "/c", "/d"}, string(os.PathListSeparator))
	if got != want {
		t.Fatalf("got %q want %q", got, want)
	}
}

func TestCommonUserBinDirsIncludesHomeLocal(t *testing.T) {
	home, err := os.UserHomeDir()
	if err != nil {
		t.Skip(err)
	}
	dirs := commonUserBinDirs()
	want := filepath.Join(home, ".local", "bin")
	found := false
	for _, d := range dirs {
		if d == want {
			found = true
			break
		}
	}
	if !found {
		t.Fatalf("expected %s in %v", want, dirs)
	}
}

func TestEnsureUserPathIdempotent(t *testing.T) {
	before := os.Getenv("PATH")
	t.Cleanup(func() { _ = os.Setenv("PATH", before) })

	EnsureUserPath()
	once := os.Getenv("PATH")
	EnsureUserPath()
	twice := os.Getenv("PATH")
	if once != twice {
		t.Fatalf("PATH changed on second EnsureUserPath")
	}
	if !strings.Contains(once, string(os.PathListSeparator)) && once == "" {
		t.Fatalf("empty PATH after EnsureUserPath")
	}
}

func TestNvmDefaultBin(t *testing.T) {
	cases := []struct {
		name    string
		aliases map[string]string
		want    string
	}{
		{"exact version", map[string]string{"default": "v20.9.0"}, "v20.9.0"},
		{"partial version takes the newest match", map[string]string{"default": "20"}, "v20.11.1"},
		{"alias of an alias", map[string]string{"default": "lts/*", "lts/*": "lts/iron", "lts/iron": "v20.9.0"}, "v20.9.0"},
		{"names a version that is not installed", map[string]string{"default": "18"}, "v22.3.0"},
		{"a loop", map[string]string{"default": "a", "a": "default"}, "v22.3.0"},
		{"no default", nil, "v22.3.0"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			home := t.TempDir()
			for _, v := range []string{"v20.9.0", "v20.11.1", "v22.3.0", "v9.0.0"} {
				if err := os.MkdirAll(filepath.Join(home, ".nvm", "versions", "node", v, "bin"), 0o755); err != nil {
					t.Fatal(err)
				}
			}
			for name, to := range tc.aliases {
				p := filepath.Join(home, ".nvm", "alias", name)
				if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
					t.Fatal(err)
				}
				if err := os.WriteFile(p, []byte(to+"\n"), 0o644); err != nil {
					t.Fatal(err)
				}
			}
			want := filepath.Join(home, ".nvm", "versions", "node", tc.want, "bin")
			if got := nvmDefaultBin(home); got != want {
				t.Fatalf("got %q want %q", got, want)
			}
		})
	}
	if got := nvmDefaultBin(t.TempDir()); got != "" {
		t.Fatalf("no nvm: got %q", got)
	}
}
