package main

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/sessionlaunch"
)

// scopeConfig: a bot (bot-s) that started spawned-s and follows followed-s,
// a worker job on worker-s, an orchestrator with lead-s and member-s, and two user
// sessions, user-s (which started child-s) and other-s.
func scopeConfig() config.AppConfig {
	agent := func(id, project, parent string) config.SessionMeta {
		return config.SessionMeta{ID: id, Name: id, ProjectID: project, Kind: sessionlaunch.KindAgent, ParentSessionID: parent}
	}
	return config.AppConfig{
		Sessions: []config.SessionMeta{
			agent("bot-s", "", ""),
			agent("spawned-s", "p1", "bot-s"),
			agent("followed-s", "p1", ""),
			agent("worker-s", "p1", "bot-s"),
			agent("lead-s", "p1", ""),
			agent("member-s", "p1", ""),
			agent("user-s", "p1", ""),
			agent("child-s", "p1", "user-s"),
			agent("other-s", "p2", ""),
			{ID: "term-s", Name: "term-s", ProjectID: "p1", Kind: sessionlaunch.KindTerminal},
		},
		Bots: []config.BotMeta{{ID: "b1", Name: "Scout", SessionID: "bot-s", FollowedSessionIDs: []string{"followed-s"}}},
		BotJobs: []config.BotJobMeta{
			{ID: "j1", BotID: "b1", SessionID: "worker-s", Status: "running"},
			{ID: "j2", BotID: "b2", SessionID: "", Status: "running"},
		},
		Orchestrators: []config.OrchestratorMeta{{ID: "t1", Title: "Ship", LeadSessionID: "lead-s"}},
		OrchestratorMembers: []config.OrchestratorMemberMeta{
			{OrchestratorID: "t1", SessionID: "lead-s", Role: "lead"},
			{OrchestratorID: "t1", SessionID: "member-s", Role: "builder", State: "active"},
		},
	}
}

func mustCaller(t *testing.T, cfg config.AppConfig, id string) control.Caller {
	t.Helper()
	c, ok := resolveCaller(cfg, id)
	if !ok {
		t.Fatalf("caller %s unknown", id)
	}
	return c
}

func TestResolveCaller_Roles(t *testing.T) {
	cfg := scopeConfig()
	cases := map[string]control.Role{
		"bot-s":    control.RoleBot,
		"worker-s": control.RoleWorker,
		"lead-s":   control.RoleLead,
		"member-s": control.RoleMember,
		"user-s":   control.RoleSession,
		"term-s":   control.RoleSession,
	}
	for id, want := range cases {
		if got := mustCaller(t, cfg, id); got.Role != want {
			t.Errorf("%s: role %s, want %s", id, got.Role, want)
		}
	}
	if c := mustCaller(t, cfg, "bot-s"); c.BotID != "b1" || c.ProjectID != "home" {
		t.Fatalf("bot caller %+v", c)
	}
	if c := mustCaller(t, cfg, "worker-s"); c.BotID != "b1" || c.JobID != "j1" {
		t.Fatalf("worker caller %+v", c)
	}
	if c := mustCaller(t, cfg, "member-s"); c.OrchestratorID != "t1" {
		t.Fatalf("member caller %+v", c)
	}
	if _, ok := resolveCaller(cfg, "ghost"); ok {
		t.Fatal("unknown session resolved")
	}
}

func TestMayDrive(t *testing.T) {
	cfg := scopeConfig()
	cases := []struct {
		caller, target string
		ok             bool
	}{
		{"user-s", "user-s", true},
		{"user-s", "child-s", true},
		{"user-s", "other-s", true},   // nobody manages it
		{"user-s", "worker-s", false}, // the bot's worker
		{"user-s", "member-s", false}, // the lead's member
		{"user-s", "bot-s", true},     // a bot's own conversation is not managed
		{"bot-s", "spawned-s", true},  // the bot started it
		{"bot-s", "followed-s", true}, // the bot follows it
		{"bot-s", "worker-s", true},   // the bot's worker
		{"bot-s", "other-s", false},   // a user session it doesn't follow
		{"bot-s", "member-s", false},
		{"lead-s", "member-s", true},
		{"member-s", "lead-s", true}, // the lead is not managed
		{"user-s", "ghost", false},
	}
	for _, tc := range cases {
		err := mayDrive(cfg, mustCaller(t, cfg, tc.caller), tc.target)
		if (err == nil) != tc.ok {
			t.Errorf("%s -> %s: err=%v, want ok=%v", tc.caller, tc.target, err, tc.ok)
		}
	}
}

func TestCallerBot(t *testing.T) {
	cfg := scopeConfig()
	if _, err := callerBot(cfg, mustCaller(t, cfg, "user-s"), ""); err == nil {
		t.Fatal("a user session acted as a bot")
	}
	if _, err := callerBot(cfg, mustCaller(t, cfg, "worker-s"), "b1"); err == nil {
		t.Fatal("a worker acted as its bot")
	}
	if _, err := callerBot(cfg, mustCaller(t, cfg, "bot-s"), "b2"); err == nil {
		t.Fatal("a bot acted for another bot")
	}
	if b, err := callerBot(cfg, mustCaller(t, cfg, "bot-s"), ""); err != nil || b.ID != "b1" {
		t.Fatalf("own bot: %v %v", b, err)
	}
}

func TestBotMayFollow(t *testing.T) {
	cfg := scopeConfig()
	bot := cfg.Bots[0]
	for _, ok := range []string{"other-s", "user-s", "followed-s"} {
		if err := botMayFollow(cfg, bot, ok); err != nil {
			t.Errorf("%s: %v", ok, err)
		}
	}
	for _, bad := range []string{"bot-s", "worker-s", "member-s", "term-s", "ghost"} {
		if err := botMayFollow(cfg, bot, bad); err == nil {
			t.Errorf("%s should not be followable", bad)
		}
	}
	// The follow limit counts sessions that still exist.
	for i := 0; i < botFollowLimit; i++ {
		id := fmt.Sprintf("s%d", i)
		cfg.Sessions = append(cfg.Sessions, config.SessionMeta{ID: id, Kind: sessionlaunch.KindAgent})
		bot.FollowedSessionIDs = append(bot.FollowedSessionIDs, id)
	}
	bot.FollowedSessionIDs = append(bot.FollowedSessionIDs, "gone-1", "gone-2")
	err := botMayFollow(cfg, bot, "other-s")
	if err == nil || !strings.Contains(err.Error(), "limit") {
		t.Fatalf("follow limit: %v", err)
	}
}

func TestBotMayAttach(t *testing.T) {
	cfg := scopeConfig()
	bot := cfg.Bots[0]
	if err := botMayAttach(cfg, bot, "spawned-s"); err != nil {
		t.Fatalf("own spawned session: %v", err)
	}
	// Attaching locks a session, so never one of the user's.
	for _, bad := range []string{"followed-s", "other-s", "user-s", "worker-s", "bot-s", "ghost"} {
		if err := botMayAttach(cfg, bot, bad); err == nil {
			t.Errorf("%s should not be attachable", bad)
		}
	}
}

func TestJobOfBot(t *testing.T) {
	cfg := scopeConfig()
	bot := cfg.Bots[0]
	if _, err := jobOfBot(cfg, bot, "j1"); err != nil {
		t.Fatal(err)
	}
	if _, err := jobOfBot(cfg, bot, "j2"); err == nil {
		t.Fatal("another bot's job")
	}
	if _, err := jobOfBot(cfg, bot, "nope"); err == nil {
		t.Fatal("missing job")
	}
}

func TestMovable(t *testing.T) {
	cfg := scopeConfig()
	withConversation := func(id string) config.SessionMeta {
		m, _ := sessionByID(cfg, id)
		m.AgentCLI, m.AgentSessionID = "codex", "conv-1"
		return m
	}
	for _, bad := range []string{"member-s", "lead-s", "worker-s", "bot-s"} {
		if err := movable(cfg, withConversation(bad)); err == nil {
			t.Errorf("%s should not move", bad)
		}
	}
	plain, _ := sessionByID(cfg, "user-s")
	if err := movable(cfg, plain); err == nil || !strings.Contains(err.Error(), "no conversation") {
		t.Fatalf("no conversation yet: %v", err)
	}
	term, _ := sessionByID(cfg, "term-s")
	if err := movable(cfg, term); err == nil {
		t.Fatal("a terminal moved")
	}
	chat := withConversation("user-s")
	chat.View = sessionlaunch.ViewChat
	if err := movable(cfg, chat); err == nil {
		t.Fatal("a chat-view session moved")
	}
}

func TestRunWorktreeSetupRunsInWorktree(t *testing.T) {
	dir := t.TempDir()
	runWorktreeSetup(dir, "pwd > setup-ran")
	raw, err := os.ReadFile(filepath.Join(dir, "setup-ran"))
	if err != nil {
		t.Fatal(err)
	}
	got, _ := filepath.EvalSymlinks(strings.TrimSpace(string(raw)))
	want, _ := filepath.EvalSymlinks(dir)
	if got != want {
		t.Fatalf("ran in %q, want %q", got, want)
	}
}
