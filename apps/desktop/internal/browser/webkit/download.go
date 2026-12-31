package webkit

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"
)

const maxDownloadNameBytes = 200

// SanitizeDownloadFilename turns a page-supplied filename into a safe single
// path component: no directory separators, no control or bidi-spoofing
// characters, and no leading dot that would create a hidden file.
func SanitizeDownloadFilename(suggested string) string {
	s := strings.ReplaceAll(suggested, "\\", "/")
	if idx := strings.LastIndex(s, "/"); idx >= 0 {
		s = s[idx+1:]
	}
	var b strings.Builder
	b.Grow(len(s))
	for _, r := range s {
		if r < 0x20 || r == 0x7f || isBidiControl(r) {
			continue
		}
		b.WriteRune(r)
	}
	name := strings.TrimSpace(b.String())
	if strings.HasPrefix(name, ".") {
		rest := strings.TrimLeft(name, ".")
		rest = strings.TrimSpace(rest)
		if rest == "" {
			return "download"
		}
		name = "_" + rest
	}
	if name == "" {
		return "download"
	}
	if len(name) > maxDownloadNameBytes {
		ext := filepath.Ext(name)
		if len(ext) > 32 || len(ext) >= len(name) {
			ext = ""
		}
		limit := maxDownloadNameBytes - len(ext)
		stem := name[:len(name)-len(ext)]
		stem = truncateUTF8(stem, limit)
		if stem == "" {
			stem = "download"
		}
		name = stem + ext
	}
	return name
}

func isBidiControl(r rune) bool {
	return r == 0x200e || r == 0x200f ||
		(r >= 0x202a && r <= 0x202e) ||
		(r >= 0x2066 && r <= 0x2069)
}

func truncateUTF8(s string, maxBytes int) string {
	if len(s) <= maxBytes {
		return s
	}
	n := 0
	for i := range s {
		if i > maxBytes {
			break
		}
		n = i
	}
	return s[:n]
}

// ResolveDownloadPath chooses a non-colliding destination strictly inside dir.
func ResolveDownloadPath(dir, suggested string) (string, error) {
	cleanDir := filepath.Clean(dir)
	if cleanDir == "" || !filepath.IsAbs(cleanDir) {
		return "", fmt.Errorf("invalid downloads directory")
	}
	name := SanitizeDownloadFilename(suggested)
	ext := filepath.Ext(name)
	stem := strings.TrimSuffix(name, ext)
	if stem == "" {
		stem, ext = name, ""
	}
	dest := filepath.Join(cleanDir, name)
	for n := 1; fileExists(dest) && n < 1000; n++ {
		candidate := fmt.Sprintf("%s (%d)%s", stem, n, ext)
		dest = filepath.Join(cleanDir, candidate)
	}
	if fileExists(dest) {
		candidate := fmt.Sprintf("%s-%d%s", stem, time.Now().UnixNano(), ext)
		dest = filepath.Join(cleanDir, candidate)
	}
	cleanDest := filepath.Clean(dest)
	rel, err := filepath.Rel(cleanDir, cleanDest)
	if err != nil || rel == "." || rel == ".." ||
		strings.HasPrefix(rel, ".."+string(filepath.Separator)) ||
		strings.ContainsRune(rel, filepath.Separator) ||
		filepath.Dir(cleanDest) != cleanDir {
		return "", fmt.Errorf("download path escapes directory")
	}
	return cleanDest, nil
}

func fileExists(path string) bool {
	_, err := os.Lstat(path)
	return err == nil
}

func defaultDownloadsDir() string {
	home, err := os.UserHomeDir()
	if err != nil || home == "" {
		return ""
	}
	dir := filepath.Join(home, "Downloads")
	_ = os.MkdirAll(dir, 0o755)
	return dir
}
