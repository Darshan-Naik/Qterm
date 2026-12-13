package account

import (
	"bytes"
	"encoding/hex"
	"image"
	"image/color"
	"image/jpeg"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestCleanNameAndPhoto(t *testing.T) {
	if CleanName("  Ada   Lovelace \n") != "Ada Lovelace" {
		t.Fatalf("CleanName failed")
	}
	long := stringsRepeat("a", NameMax+10)
	if len(CleanName(long)) != NameMax {
		t.Fatalf("CleanName should clamp")
	}
	if CleanPhoto("data:image/png;base64,xx") != "" {
		t.Fatalf("non-jpeg should reject")
	}
	ok := photoPrefix + "qq=="
	if CleanPhoto(ok) != ok {
		t.Fatalf("valid jpeg data url should pass")
	}
}

func TestStoreRoundTrip(t *testing.T) {
	dir := t.TempDir()
	s := NewStore(dir)
	if r := s.SetName("  Sam  "); !r.OK {
		t.Fatalf("SetName: %s", r.Error)
	}
	p, err := s.Get()
	if err != nil || p.Name != "Sam" || p.ID == "" || p.Color == "" {
		t.Fatalf("Get = %+v err=%v", p, err)
	}
	jpeg := []byte{0xff, 0xd8, 0xff, 0xd9}
	path := filepath.Join(dir, "a.jpg")
	if err := os.WriteFile(path, jpeg, 0o644); err != nil {
		t.Fatal(err)
	}
	if r := s.SetPhotoFromFile(path); !r.OK {
		t.Fatalf("SetPhotoFromFile: %s", r.Error)
	}
	p, _ = s.Get()
	if p.Photo == "" {
		t.Fatalf("expected photo")
	}
	if r := s.SetPhoto(nil); !r.OK {
		t.Fatalf("clear photo: %s", r.Error)
	}
	p, _ = s.Get()
	if p.Photo != "" {
		t.Fatalf("photo should clear")
	}
}

func TestInitials(t *testing.T) {
	if Initials("Ada Lovelace") != "AL" {
		t.Fatalf("Initials = %q", Initials("Ada Lovelace"))
	}
	if Initials("") != "?" {
		t.Fatalf("empty initials")
	}
}

func TestParseDSCLJPEGPhotoAndEncode(t *testing.T) {
	// Generate a small real JPEG.
	img := image.NewRGBA(image.Rect(0, 0, 32, 32))
	for y := 0; y < 32; y++ {
		for x := 0; x < 32; x++ {
			img.Set(x, y, color.RGBA{R: 120, G: 80, B: 200, A: 255})
		}
	}
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, img, &jpeg.Options{Quality: 85}); err != nil {
		t.Fatal(err)
	}
	rawJPEG := buf.Bytes()

	// 1. Hex-encoded dscl output with whitespace and header.
	hexOut := "JPEGPhoto:\n " + hex.EncodeToString(rawJPEG[:8]) + " \n " + hex.EncodeToString(rawJPEG[8:]) + "\n"
	parsed, err := parseDSCLJPEGPhoto([]byte(hexOut))
	if err != nil {
		t.Fatalf("parse hex: %v", err)
	}
	if !bytes.Equal(parsed, rawJPEG) {
		t.Fatalf("parsed hex mismatch")
	}
	url, err := encodeAvatarJPEG(parsed)
	if err != nil || !strings.HasPrefix(url, photoPrefix) || CleanPhoto(url) == "" {
		t.Fatalf("encodeAvatarJPEG failed: err=%v urlLen=%d", err, len(url))
	}

	// 2. Raw binary JPEG after JPEGPhoto: header.
	binOut := append([]byte("JPEGPhoto:\n"), rawJPEG...)
	parsedBin, err := parseDSCLJPEGPhoto(binOut)
	if err != nil || !bytes.Equal(parsedBin, rawJPEG) {
		t.Fatalf("parse binary: err=%v", err)
	}

	// 3. Invalid non-JPEG output is rejected.
	if _, err := parseDSCLJPEGPhoto([]byte("JPEGPhoto:\n 00112233\n")); err == nil {
		t.Fatal("expected error for non-JPEG bytes")
	}

	// 4. Oversized JPEG gets cropped and resized to fit PhotoMax.
	big := image.NewRGBA(image.Rect(0, 0, 640, 480))
	for y := 0; y < 480; y++ {
		for x := 0; x < 640; x++ {
			big.Set(x, y, color.RGBA{R: uint8(x * 3 % 255), G: uint8(y * 5 % 255), B: uint8((x + y) % 255), A: 255})
		}
	}
	var bigBuf bytes.Buffer
	if err := jpeg.Encode(&bigBuf, big, &jpeg.Options{Quality: 95}); err != nil {
		t.Fatal(err)
	}
	shrunk, err := encodeAvatarJPEG(bigBuf.Bytes())
	if err != nil || CleanPhoto(shrunk) == "" {
		t.Fatalf("shrunk encode failed: err=%v len=%d", err, len(shrunk))
	}
}

func stringsRepeat(s string, n int) string {
	b := make([]byte, 0, len(s)*n)
	for i := 0; i < n; i++ {
		b = append(b, s...)
	}
	return string(b)
}
