package core

import (
	"os"
	"path/filepath"
	"testing"
)

func TestLastCustomTitleFromJSONL(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "s.jsonl")
	body := "" +
		"{\"type\":\"user\",\"message\":\"hi\"}\n" +
		"{\"type\":\"custom-title\",\"customTitle\":\"old-name\"}\n" +
		"{\"type\":\"ai-title\",\"aiTitle\":\"Ignore this sentence title\"}\n" +
		"{\"type\":\"custom-title\",\"customTitle\":\"fix-auth-token-expiry\"}\n"
	if err := os.WriteFile(path, []byte(body), 0o644); err != nil {
		t.Fatal(err)
	}
	got := LastCustomTitleFromJSONL(path)
	if got != "fix-auth-token-expiry" {
		t.Fatalf("got %q", got)
	}
	if LastCustomTitleFromJSONL(filepath.Join(dir, "missing.jsonl")) != "" {
		t.Fatal("missing file should be empty")
	}

	aiPath := filepath.Join(dir, "ai.jsonl")
	aiBody := "{\"type\":\"user\"}\n{\"type\":\"ai-title\",\"aiTitle\":\"Fix sidebar icons\"}\n"
	if err := os.WriteFile(aiPath, []byte(aiBody), 0o644); err != nil {
		t.Fatal(err)
	}
	title, isUser := LastTranscriptTitleFromJSONL(aiPath)
	if title != "Fix sidebar icons" || isUser {
		t.Fatalf("got (%q, %v), want (Fix sidebar icons, false)", title, isUser)
	}
	title, isUser = LastTranscriptTitleFromJSONL(path)
	if title != "fix-auth-token-expiry" || !isUser {
		t.Fatalf("custom-title should outrank ai-title, got (%q, %v)", title, isUser)
	}
}
