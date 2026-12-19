package main

import (
	"encoding/base64"
	"os"
	"testing"

	"qterm/internal/chat"
)

func TestWriteQuickEntryImage(t *testing.T) {
	want := []byte("png-bytes")
	path, err := writeQuickEntryImage(chat.Image{MediaType: "image/png", Data: base64.StdEncoding.EncodeToString(want)})
	if err != nil {
		t.Fatal(err)
	}
	defer os.Remove(path)
	got, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != string(want) {
		t.Fatalf("got %q, want %q", got, want)
	}
}

func TestSubmitQuickEntryWithNeedsProjectAndPrompt(t *testing.T) {
	a := &App{}
	if res := a.SubmitQuickEntryWith(QuickEntryInput{Text: "hi"}); res.OK || res.Error == "" {
		t.Fatalf("missing project should fail, got %+v", res)
	}
	if res := a.SubmitQuickEntryWith(QuickEntryInput{ProjectID: "p"}); res.OK || res.Error == "" {
		t.Fatalf("empty prompt should fail, got %+v", res)
	}
	if res := a.SubmitQuickEntryWith(QuickEntryInput{ProjectID: "p", Text: "hi", ImageDataURL: "data:image/png;base64,"}); res.OK {
		t.Fatalf("bad image should fail, got %+v", res)
	}
}

func TestQuickEntryAdapterRefusesPlainTerminal(t *testing.T) {
	a := &App{}
	if _, err := a.quickEntryAdapter("plain"); err == nil {
		t.Fatal("plain terminal should be refused")
	}
}
