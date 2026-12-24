package main

import (
	"path/filepath"
	"testing"

	"qterm/internal/activity"
	"qterm/internal/chat"
	"qterm/internal/config"
)

// trackActivity gives a test app its tracker, with every terminal up.
func trackActivity(a *App) *App {
	a.activity = activity.New(activity.Sources{
		TerminalUp: func(string) bool { return true },
		Chat:       a.chatActivity,
	})
	a.activity.Subscribe(a.onActivityChange)
	return a
}

func block(a *App, id string) {
	a.activity.Apply(id, activity.Event{Kind: activity.Blocked})
}

func finishTurn(a *App, id string) {
	a.activity.Apply(id, activity.Event{Kind: activity.Prompt})
	a.activity.Apply(id, activity.Event{Kind: activity.TurnEnd})
}

func activityApp(t *testing.T, edit func(cfg *config.AppConfig)) (*App, *badgePoster) {
	t.Helper()
	store := config.NewTestStore(filepath.Join(t.TempDir(), "config.json"))
	t.Cleanup(store.Close)
	_ = store.Update(edit)
	p := &badgePoster{}
	a := &App{store: store, poster: p, chat: chat.NewManager(nil, nil)}
	a.chat.SetTurnObserver(a.onChatTurn)
	return trackActivity(a), p
}

func TestTeamMembersReportToTheirLeadNotTheUser(t *testing.T) {
	a, p := activityApp(t, func(cfg *config.AppConfig) {
		cfg.Teams = []config.TeamMeta{{ID: "t", LeadSessionID: "lead", Status: "active"}, {ID: "old", LeadSessionID: "past", Status: "done"}}
		cfg.TeamMembers = []config.TeamMemberMeta{{TeamID: "t", SessionID: "member", Role: "builder"}}
	})
	finishTurn(a, "member")
	block(a, "member")
	finishTurn(a, "lead")
	if len(p.posted) != 0 {
		t.Fatalf("a live team's routine reached the user: %+v", p.posted)
	}
	block(a, "lead")
	finishTurn(a, "past")
	if len(p.posted) != 2 {
		t.Fatalf("the lead's question and an ended team's session should: %+v", p.posted)
	}
}

func TestStoppedChatTurnIsNotAnnounced(t *testing.T) {
	a, p := activityApp(t, func(cfg *config.AppConfig) {
		cfg.Sessions = []config.SessionMeta{{ID: "s", View: "chat", AdapterID: "claude"}}
	})
	a.chat.SetWorking("s", true)
	if !a.activity.State("s").Working {
		t.Fatal("should be working")
	}
	a.chat.NoteStopping("s")
	a.chat.SetWorking("s", false)
	if s := a.activity.State("s"); s.Unread || s.Working || len(p.posted) != 0 {
		t.Fatalf("got %+v, posted %+v", s, p.posted)
	}
}

func TestStopKeyEndsATerminalTurn(t *testing.T) {
	a, _ := activityApp(t, func(*config.AppConfig) {})
	a.activity.Apply("s", activity.Event{Kind: activity.Prompt})
	a.noteStopKey("s", []byte("x"))
	a.noteStopKey("s", []byte("\x1b[A")) // an arrow key
	if !a.activity.State("s").Working {
		t.Fatal("typing stopped it")
	}
	a.noteStopKey("s", []byte{0x1b})
	if a.activity.State("s").Working {
		t.Fatal("still working after Escape")
	}
}

func TestAgentThatDiedIsNotWorking(t *testing.T) {
	a, _ := activityApp(t, func(*config.AppConfig) {})
	a.activity.Apply("s", activity.Event{Kind: activity.Prompt})
	a.noteCommandFinished("s")
	if s := a.activity.State("s"); s.Working || s.AgentUp {
		t.Fatalf("got %+v", s)
	}
	// A plain command that asked to be noticed stays noticed.
	a.noteAttention("shell", "", "Build finished")
	a.noteCommandFinished("shell")
	if !a.activity.State("shell").Flagged {
		t.Fatal("the shell's notification was dropped")
	}
}
