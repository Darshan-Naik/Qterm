package acp

import (
	"testing"

	"qterm/internal/chat"
)

func TestPromptCarriesAttachmentsTheAgentTakes(t *testing.T) {
	c := &connection{promptCaps: jsonValue{"image": true, "embeddedContext": true}}
	blocks := c.toPrompt("look", []chat.Image{
		{MediaType: "image/png", Data: "aW1n"},
		{MediaType: chat.MediaTypePDF, Data: "cGRm"},
	})
	if len(blocks) != 3 {
		t.Fatalf("want text, image and resource blocks, got %+v", blocks)
	}
	img := asRecord(blocks[1])
	if img["type"] != "image" || img["mimeType"] != "image/png" || img["data"] != "aW1n" {
		t.Fatalf("image block: %+v", img)
	}
	doc := asRecord(blocks[2])
	res := asRecord(doc["resource"])
	if doc["type"] != "resource" || res["mimeType"] != chat.MediaTypePDF || res["blob"] != "cGRm" || asString(res["uri"]) == "" {
		t.Fatalf("resource block: %+v", doc)
	}
}

func TestAcceptsAttachmentFollowsPromptCapabilities(t *testing.T) {
	c := &connection{promptCaps: jsonValue{"image": true}}
	if !c.AcceptsAttachment("image/jpeg") {
		t.Fatal("images are taken when the agent says so")
	}
	if c.AcceptsAttachment(chat.MediaTypePDF) {
		t.Fatal("PDFs need embedded context")
	}
	none := &connection{promptCaps: jsonValue{}}
	if none.AcceptsAttachment("image/png") {
		t.Fatal("an agent that says nothing takes no images")
	}
}
