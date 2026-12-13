package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"qterm/internal/chat"
)

func TestReadAttachment(t *testing.T) {
	dir := t.TempDir()
	png := filepath.Join(dir, "shot.PNG")
	if err := os.WriteFile(png, []byte("img"), 0o644); err != nil {
		t.Fatal(err)
	}
	img, err := readAttachment(png)
	if err != nil || img.MediaType != "image/png" || img.Data != "aW1n" {
		t.Fatalf("image: %+v %v", img, err)
	}

	pdf := filepath.Join(dir, "spec.pdf")
	if err := os.WriteFile(pdf, make([]byte, 6<<20), 0o644); err != nil {
		t.Fatal(err)
	}
	if doc, err := readAttachment(pdf); err != nil || doc.MediaType != chat.MediaTypePDF {
		t.Fatalf("a 6 MB PDF fits: %v", err)
	}

	big := filepath.Join(dir, "big.jpg")
	if err := os.WriteFile(big, make([]byte, 6<<20), 0o644); err != nil {
		t.Fatal(err)
	}
	if _, err := readAttachment(big); err == nil || !strings.Contains(err.Error(), "too large") {
		t.Fatalf("a 6 MB image is refused: %v", err)
	}
	if _, err := readAttachment(filepath.Join(dir, "notes.txt")); err == nil {
		t.Fatal("only images and PDFs")
	}
}
