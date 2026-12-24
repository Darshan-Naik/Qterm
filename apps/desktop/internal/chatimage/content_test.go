package chatimage

import (
	"encoding/base64"
	"os"
	"path/filepath"
	"testing"
)

func TestFromContentReadsEveryShape(t *testing.T) {
	Init(t.TempDir())
	png := func(s string) string { return base64.StdEncoding.EncodeToString([]byte(s)) }
	paths := FromContent([]any{
		map[string]any{"type": "text", "text": "hi"},
		map[string]any{"type": "image", "source": map[string]any{"type": "base64", "media_type": "image/png", "data": png("one")}},
		map[string]any{"type": "image", "mimeType": "image/jpeg", "data": png("two")},
		map[string]any{"type": "inputImage", "imageUrl": "data:image/webp;base64," + png("three")},
		map[string]any{"type": "image", "mimeType": "text/html", "data": png("no")},
		map[string]any{"type": "inputImage", "imageUrl": "https://example.com/a.png"},
		"odd",
	})
	if len(paths) != 3 {
		t.Fatalf("paths: %v", paths)
	}
	for i, ext := range []string{".png", ".jpg", ".webp"} {
		if _, err := os.Stat(paths[i]); err != nil || filepath.Ext(paths[i]) != ext {
			t.Errorf("%d: %s %v", i, paths[i], err)
		}
	}
	many := make([]any, 40)
	for i := range many {
		many[i] = map[string]any{"type": "image", "mimeType": "image/png", "data": png(string(rune('a' + i)))}
	}
	if got := len(FromContent(many)); got != maxPerResult {
		t.Fatalf("kept %d", got)
	}
}
