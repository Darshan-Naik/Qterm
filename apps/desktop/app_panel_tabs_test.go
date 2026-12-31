package main

import (
	"reflect"
	"testing"

	"qterm/internal/config"
)

func TestTabPanelKeys(t *testing.T) {
	id := "qterm-file:projectId=P1&path=src%2Fa.ts"
	base, key, sid, ok := parsePanelKey("tab:" + id)
	if !ok || base != "tab" || key != "tab:"+id || sid != "" {
		t.Fatalf("got base=%q key=%q sid=%q ok=%v", base, key, sid, ok)
	}
	for _, bad := range []string{"tab", "tab:", "tab: "} {
		if _, _, _, ok := parsePanelKey(bad); ok {
			t.Errorf("%q should be rejected", bad)
		}
	}
}

func TestHandedTextIsTakenOnce(t *testing.T) {
	a := &App{}
	a.HandOverText("tab", TextDraft{Version: "v"})
	if got := a.TakeHandedText("tab"); !got.Found || got.Draft.Version != "v" {
		t.Fatalf("an emptied file is still an edit: %+v", got)
	}
	if got := a.TakeHandedText("tab"); got.Found {
		t.Fatalf("given twice: %+v", got)
	}
}

func TestPruneSessionKeepsOtherTabs(t *testing.T) {
	leaf := config.SplitNode{Type: "leaf", ID: "p", SessionID: "s1", Tabs: []string{"file", "s1", "s2"}}
	got, changed := pruneSessionFromLayout(leaf, "s1")
	if !changed || got.SessionID != "s2" || !reflect.DeepEqual(got.Tabs, []string{"file", "s2"}) {
		t.Fatalf("got %+v changed=%v", got, changed)
	}
	if !reflect.DeepEqual(leaf.Tabs, []string{"file", "s1", "s2"}) {
		t.Fatalf("the saved layout was changed in place: %v", leaf.Tabs)
	}
	got, changed = pruneSessionFromLayout(leaf, "file")
	if !changed || got.SessionID != "s1" || !reflect.DeepEqual(got.Tabs, []string{"s1", "s2"}) {
		t.Fatalf("got %+v changed=%v", got, changed)
	}
	if _, changed := pruneSessionFromLayout(leaf, "other"); changed {
		t.Fatal("nothing to prune")
	}
	only := config.SplitNode{Type: "leaf", ID: "p", SessionID: "s1"}
	if got, changed := pruneSessionFromLayout(only, "s1"); !changed || got.Type != "" {
		t.Fatalf("an empty pane should go: %+v", got)
	}
}
