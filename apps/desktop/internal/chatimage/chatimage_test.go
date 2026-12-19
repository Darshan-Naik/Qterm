package chatimage

import (
	"bytes"
	"encoding/base64"
	"image"
	"image/color"
	"image/png"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func pngB64(t *testing.T, w, h int) string {
	t.Helper()
	img := image.NewNRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			img.Set(x, y, color.NRGBA{R: 200, G: 40, B: 90, A: 255})
		}
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		t.Fatal(err)
	}
	return base64.StdEncoding.EncodeToString(buf.Bytes())
}

func TestThumbnailShrinksToTheLongSide(t *testing.T) {
	thumb, ok := Thumbnail("image/png", pngB64(t, 1200, 600))
	if !ok || !strings.HasPrefix(thumb, "data:image/png;base64,") {
		t.Fatalf("thumb: %v %.40s", ok, thumb)
	}
	raw, _ := base64.StdEncoding.DecodeString(strings.TrimPrefix(thumb, "data:image/png;base64,"))
	img, err := png.Decode(bytes.NewReader(raw))
	if err != nil {
		t.Fatal(err)
	}
	if b := img.Bounds(); b.Dx() != ThumbMax || b.Dy() != ThumbMax/2 {
		t.Fatalf("size %v", b)
	}
	r, g, b, _ := img.At(10, 10).RGBA()
	if r>>8 != 200 || g>>8 != 40 || b>>8 != 90 {
		t.Fatalf("colour kept: %d %d %d", r>>8, g>>8, b>>8)
	}
	if _, ok := Thumbnail("application/pdf", "eA=="); ok {
		t.Fatal("a PDF has no thumbnail")
	}
}

func TestKeepAndPrune(t *testing.T) {
	Init(t.TempDir())
	b64 := pngB64(t, 4, 4)
	path := Keep("image/png", b64)
	if path == "" || !IsKept(path) || Keep("image/png", b64) != path {
		t.Fatalf("kept once, by content: %q", path)
	}
	if IsKept(filepath.Join(filepath.Dir(path), "..", "x.png")) {
		t.Fatal("only kept copies are served")
	}
	old := time.Now().Add(-2 * KeepFor)
	_ = os.Chtimes(path, old, old)
	Prune(filepath.Dir(path), KeepFor)
	if _, err := os.Stat(path); !os.IsNotExist(err) {
		t.Fatal("old copies are cleared")
	}
}
