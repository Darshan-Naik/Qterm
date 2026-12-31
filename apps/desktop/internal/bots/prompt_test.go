package bots

import (
	"strings"
	"testing"

	"qterm/internal/chat"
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
	for _, s := range []string{"Build failed.", "⚠️ Warning: mail is signed out."} {
		if IsSilentReply(s) {
			t.Errorf("%q is a real reply", s)
		}
	}
	if !IsSilentReply("⚠️ Warning: mail is signed out.\n\n—") {
		t.Error("a warning over nothing to say is still nothing to say")
	}
}

func TestInstructions(t *testing.T) {
	out := Instructions("Reviewer", "Reviews diffs", "Be thorough.", "/tmp/MEMORY.md", "- 2026-01-01: Use pnpm", []NoteSummary{
		{Name: "style", Path: "/tmp/notes/style.md", FirstLine: "Style rules"},
	})
	for _, want := range []string{"bot_dispatch", "bot_jobs", "bot_message_job", "bot_save_note", "style: Style rules", "Use pnpm",
		"## Fixed rules", "## What you can use", "bot_start_session", "bot_set_access", "bot_end_sessions", "bot_follow_session", "## Learning the user", "replaces in bot_remember", "create_schedule", "list_schedules",
		"## Your face", "one small edit to a file", "change across several files yourself: that is a job"} {
		if !strings.Contains(out, want) {
			t.Errorf("missing %q in instructions", want)
		}
	}
}

func TestSplitReply(t *testing.T) {
	for in, want := range map[string][2]string{
		"All green.": {"", "All green."},
		"⚠️ Warning: calendar is signed out.\n\nThree meetings.": {"calendar is signed out.", "Three meetings."},
		"**⚠ Warning: the VPN is off**\nDone.":                   {"the VPN is off", "Done."},
		"Done. ⚠️ mind the gap":                                  {"", "Done. ⚠️ mind the gap"},
	} {
		if warning, body := SplitReply(in); warning != want[0] || body != want[1] {
			t.Errorf("%q: %q, %q", in, warning, body)
		}
	}
}

func TestWorkerInstructionsSayWhereItWorks(t *testing.T) {
	w := Worker{BotName: "Reviewer", Title: "Review PR 4", JobID: "j1", WorkDir: "/data/bots/b1/work"}
	none := WorkerInstructions(w)
	if !strings.Contains(none, `"/data/bots/b1/work/j1"`) || !strings.Contains(none, "A repository you clone") {
		t.Fatalf("about no project: %s", none)
	}
	w.ProjectName, w.ProjectPath, w.Branch = "Core", "/code/core-wt", "fix/a"
	about := WorkerInstructions(w)
	for _, want := range []string{`Core, at "/code/core-wt" (a worktree on fix/a)`, "worktree add --detach \"/data/bots/b1/work/j1/checkout\"", "do not edit"} {
		if !strings.Contains(about, want) {
			t.Errorf("missing %q", want)
		}
	}
}

func TestReplies(t *testing.T) {
	items := []chat.Item{
		{Kind: "assistant", ID: "hello", Text: "Hi."},
		{Kind: "user", ID: "u1"}, {Kind: "assistant", ID: "a1", Text: "On it."}, {Kind: "tool", ID: "t"}, {Kind: "assistant", ID: "a2", Text: "Done."},
		{Kind: "user", ID: "u2"}, {Kind: "assistant", ID: "quiet", Text: NothingToSay},
		{Kind: "user", ID: "u3"}, {Kind: "assistant", ID: "a3", Text: "And this."},
	}
	got := Replies(items, false)
	if len(got) != 3 || got[1] != (Reply{FirstID: "a1", ItemID: "a2"}) || got[2].ItemID != "a3" {
		t.Fatalf("replies %+v", got)
	}
	if n := len(Replies(items, true)); n != 2 {
		t.Fatalf("%d while the last is being written", n)
	}
	for id, want := range map[string]int{"a3": 0, "a2": 1, "hello": 2, "gone": 2} {
		if left := UnreadAfter(2, got, id); left != want {
			t.Errorf("after %s: %d unread, want %d", id, left, want)
		}
	}
	if left := UnreadAfter(5, got, "gone"); left != 3 {
		t.Errorf("no more unread than replies: %d", left)
	}
}
