package codex

import (
	"testing"

	"qterm/internal/chat"
)

func TestInputCarriesImagesAsDataURLs(t *testing.T) {
	c := &connection{}
	input := c.toInput("look", []chat.Image{{MediaType: "image/png", Data: "aW1n"}})
	if len(input) != 2 {
		t.Fatalf("want text and image items, got %+v", input)
	}
	img := asRecord(input[1])
	if img["type"] != "image" || img["url"] != "data:image/png;base64,aW1n" {
		t.Fatalf("image item: %+v", img)
	}
	if !c.AcceptsAttachment("image/webp") || c.AcceptsAttachment(chat.MediaTypePDF) {
		t.Fatal("codex takes images, not PDFs")
	}
}
