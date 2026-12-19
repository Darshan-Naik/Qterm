package bots

import (
	"strings"
	"testing"
)

func TestFormatAndParseJobMessage(t *testing.T) {
	kinds := []JobMessageKind{
		JobMessageDone,
		JobMessageFailed,
		JobMessageNeedsYou,
		JobMessageCancelledByUser,
		JobMessageTakenOver,
	}
	for _, k := range kinds {
		msg := FormatJobMessage(k, "Review PR [42]\nfast", "api · core", "job-1", "All checks passed.")
		parsed := ParseJobMessage(msg)
		if parsed == nil {
			t.Fatalf("failed to parse %s: %q", k, msg)
		}
		if parsed.What != k || parsed.JobID != "job-1" || parsed.Body != "All checks passed." {
			t.Fatalf("mismatch for %s: %+v", k, parsed)
		}
		if !IsInternalMessage(msg) {
			t.Fatalf("expected internal message for %s", k)
		}
	}
	if ParseJobMessage("hello from user") != nil {
		t.Fatal("ordinary text parsed as job message")
	}
}

func TestFormatAndParsePeerAndSessionMessages(t *testing.T) {
	peer := FormatPeerMessage("Reviewer", "b1", "Found 2 issues.", "bot")
	gotPeer := ParsePeerMessage(peer)
	if gotPeer == nil || gotPeer.FromName != "Reviewer" || gotPeer.FromBotID != "b1" || gotPeer.Body != "Found 2 issues." {
		t.Fatalf("peer: %+v", gotPeer)
	}

	toSession := FormatPeerMessage("Reviewer", "b1", "Looks good.", "session")
	gotToSession := ParsePeerMessage(toSession)
	if gotToSession == nil || gotToSession.Body != "Looks good." {
		t.Fatalf("peer to session: %+v", gotToSession)
	}

	asked := FormatSessionMessage("Fix bug", "s-9", "Can you check auth.go?")
	gotAsked := ParseSessionMessage(asked)
	if gotAsked == nil || gotAsked.FromName != "Fix bug" || gotAsked.FromSessionID != "s-9" || gotAsked.Body != "Can you check auth.go?" {
		t.Fatalf("asked: %+v", gotAsked)
	}

	follow := FormatFollowMessage(FollowNeedsInput, "Refactor", "desktop", "s-3", "Allow rm?")
	gotFollow := ParseFollowMessage(follow)
	if gotFollow == nil || gotFollow.What != FollowNeedsInput || gotFollow.SessionID != "s-3" || gotFollow.Body != "Allow rm?" {
		t.Fatalf("follow: %+v", gotFollow)
	}
}

func TestIsSilentReply(t *testing.T) {
	for _, s := range []string{"", " ", "—", "–", "-", "."} {
		if !IsSilentReply(s) {
			t.Errorf("%q should be silent", s)
		}
	}
	if IsSilentReply("Build failed.") {
		t.Fatal("real reply marked silent")
	}
}

func TestInstructionsWithNotes(t *testing.T) {
	out := InstructionsWithNotes("Reviewer", "Reviews diffs", "Be thorough.", "/tmp/MEMORY.md", "- 2026-01-01: Use pnpm", []NoteSummary{
		{Name: "style", Path: "/tmp/notes/style.md", FirstLine: "Style rules"},
	})
	for _, want := range []string{"bot_dispatch", "bot_jobs", "bot_message_job", "bot_save_note", "style: Style rules", "Use pnpm",
		"## Fixed rules", "## What you can use", "spawn_session", "bot_follow_session", "create_worktree", "automations_create", "automations_list",
		"## Your face", "one small edit to a file", "change across several files yourself: that is a job"} {
		if !strings.Contains(out, want) {
			t.Errorf("missing %q in instructions", want)
		}
	}
}
