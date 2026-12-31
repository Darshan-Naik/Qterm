package webkit

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestSanitizeDownloadFilename(t *testing.T) {
	cases := []struct {
		in   string
		want string
	}{
		{"report.zip", "report.zip"},
		{"../../etc/passwd", "passwd"},
		{`..\..\evil.sh`, "evil.sh"},
		{"/tmp/nested/file.txt", "file.txt"},
		{".zshrc", "_zshrc"},
		{"..env", "_env"},
		{"...", "download"},
		{".", "download"},
		{"..", "download"},
		{"", "download"},
		{"   ", "download"},
		{"bad\x00name\r\n.pdf", "badname.pdf"},
		{"spoof\u202egnp.exe", "spoofgnp.exe"},
		{"...hidden.tar.gz", "_hidden.tar.gz"},
	}
	for _, tc := range cases {
		got := SanitizeDownloadFilename(tc.in)
		if got != tc.want {
			t.Errorf("SanitizeDownloadFilename(%q) = %q, want %q", tc.in, got, tc.want)
		}
		if strings.HasPrefix(got, ".") {
			t.Errorf("SanitizeDownloadFilename(%q) produced hidden dotfile %q", tc.in, got)
		}
		if strings.ContainsAny(got, "/\\") {
			t.Errorf("SanitizeDownloadFilename(%q) retained separator %q", tc.in, got)
		}
	}
}

func TestResolveDownloadPathContainmentAndCollisions(t *testing.T) {
	dir := t.TempDir()

	p1, err := ResolveDownloadPath(dir, "../../.bashrc")
	if err != nil {
		t.Fatalf("resolve: %v", err)
	}
	if filepath.Dir(p1) != dir || filepath.Base(p1) != "_bashrc" {
		t.Fatalf("unexpected resolved path %q (dir %q)", p1, dir)
	}

	// Collisions append " (1)", " (2)" while preserving extension.
	first, err := ResolveDownloadPath(dir, "archive.zip")
	if err != nil {
		t.Fatalf("first: %v", err)
	}
	if err := os.WriteFile(first, []byte("x"), 0o600); err != nil {
		t.Fatalf("write: %v", err)
	}
	second, err := ResolveDownloadPath(dir, "archive.zip")
	if err != nil {
		t.Fatalf("second: %v", err)
	}
	if filepath.Base(second) != "archive (1).zip" {
		t.Fatalf("expected archive (1).zip, got %q", filepath.Base(second))
	}
	if filepath.Dir(second) != dir {
		t.Fatalf("escaped dir: %q", second)
	}
}
