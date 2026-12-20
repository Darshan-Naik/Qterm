package main

import (
	"testing"

	"qterm/internal/notch"
	"qterm/internal/notify"
)

func TestNotchNoteForApproval(t *testing.T) {
	a := &App{}
	n := a.notchNoteFor(notify.Note{ID: "t", Title: "api needs your approval", SessionID: "s1", ApprovalID: "ap1"}, notify.KindNeedsInput)
	if n.kind != notch.KindApproval || n.reply != nil {
		t.Fatalf("approval: kind %s reply %v", n.kind, n.reply != nil)
	}
	labels := []string{}
	for _, act := range n.actions {
		labels = append(labels, act.label)
	}
	if len(labels) != 3 || labels[0] != "Allow" || labels[1] != "Deny" || labels[2] != "Open" {
		t.Fatalf("actions %v", labels)
	}
}

func TestNotchNoteForReplies(t *testing.T) {
	a := &App{}
	in := a.notchNoteFor(notify.Note{Title: "api needs input", SessionID: "s1"}, notify.KindNeedsInput)
	if in.kind != notch.KindInput || in.reply == nil || in.replyPlaceholder == "" {
		t.Fatal("needs input takes a reply")
	}
	done := a.notchNoteFor(notify.Note{Title: "api finished", SessionID: "s1"}, notify.KindTaskComplete)
	if done.kind != notch.KindDone || done.reply == nil {
		t.Fatal("a finished turn takes a reply")
	}
	// An approval the banner can't answer (a plan, a form) opens the app instead.
	plan := a.notchNoteFor(notify.Note{Title: "api needs your approval", SessionID: "s1"}, notify.KindNeedsInput)
	if plan.reply != nil || len(plan.actions) != 0 {
		t.Fatal("unanswerable approval has no reply or buttons")
	}
	cmd := a.notchNoteFor(notify.Note{Title: "zsh command finished", SessionID: "s1"}, notify.KindCommandDone)
	if cmd.reply != nil {
		t.Fatal("a finished command takes no reply")
	}
}

func TestNotchNoteSkippedWithoutWindow(t *testing.T) {
	a := &App{}
	if a.showNotchNote(notchNote{title: "x"}) {
		t.Fatal("no notch window: falls back to the banner")
	}
}

func TestNotchDropTag(t *testing.T) {
	n := &notchState{entries: map[string]*notchEntry{
		"a": {alert: NotchAlert{ID: "a", Tag: "t1"}},
		"b": {alert: NotchAlert{ID: "b", Tag: "t2"}},
	}, order: []string{"a", "b"}, active: "a"}
	if !n.dropTagLocked("t1") {
		t.Fatal("dropped")
	}
	if _, ok := n.entries["a"]; ok || n.active != "" || len(n.order) != 1 || n.order[0] != "b" {
		t.Fatalf("state after drop: %+v active %q", n.order, n.active)
	}
	if n.dropTagLocked("missing") {
		t.Fatal("nothing to drop")
	}
}
