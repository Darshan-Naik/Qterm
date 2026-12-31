package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"qterm/internal/agentcli"
	"qterm/internal/agentcli/core"
	"qterm/internal/agentpick"
	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/orchestrators"
	"qterm/internal/project"
	ptymgr "qterm/internal/pty"
)

// teamApp is a repo with a chat ready to lead ("lead", on the fake agent), and
// codex and gemini installed, both answered by the fake provider.
func teamApp(t *testing.T) (*App, *fakeProvider, *controlHost, string) {
	t.Helper()
	repo := gitRepo(t)
	lead := chatSession("lead")
	lead.Name, lead.ProjectID, lead.Cwd = "Fix the parser", "p1", repo
	lead.AgentCLI, lead.AgentSessionID = "fake", "conv-1"
	a, prov := limitApp(t, lead)
	prov.history = []chat.Item{{Kind: "user", ID: "u", Text: "fix the parser"}, {Kind: "assistant", ID: "r", Text: "On it."}}
	a.pty = ptymgr.NewManager("/bin/sh", nil, nil)
	t.Cleanup(a.pty.CloseAll)
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Projects = []config.ProjectMeta{{ID: "p1", Name: "Core", Path: repo}}
	})
	a.projects = project.NewService(a.store)
	a.askLimitReset = func(string) int64 { return 0 }

	bin := t.TempDir()
	for _, name := range []string{"codex", "gemini"} {
		if err := os.WriteFile(filepath.Join(bin, name), []byte("#!/bin/sh\nexit 0\n"), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	t.Setenv("PATH", bin+string(os.PathListSeparator)+os.Getenv("PATH"))
	agentcli.CLIInstalls(true)
	a.chatProviderFor = func(id string) (core.ChatProvider, bool) {
		return prov, id == "fake" || id == "codex" || id == "gemini"
	}
	a.health().Works("codex")
	a.health().Works("gemini")
	a.startOrchestrators()
	return a, prov, &controlHost{app: a}, repo
}

// lead makes the session a lead and lets it start as one.
func promote(t *testing.T, a *App, prov *fakeProvider, h *controlHost) string {
	t.Helper()
	a.chat.SyncMeta("lead", chat.ModeAuto, "", "")
	out, err := control.RunTool(h, "become_orchestrator", "lead", map[string]any{"title": "Parser", "brief": "Make the parser fast."})
	if err != nil {
		t.Fatal(err)
	}
	waitFor(t, "the lead to start", func() bool { c := prov.conn("lead"); return !isMoving("lead") && c != nil && len(c.messages()) == 1 })
	a.chat.SetWorking("lead", false)
	return out.(map[string]any)["orchestratorId"].(string)
}

func hire(t *testing.T, a *App, prov *fakeProvider, h *controlHost, args map[string]any) string {
	t.Helper()
	args["title"], args["charter"] = "the lexer", "Speed the lexer up."
	out, err := control.RunTool(h, "team_hire", "lead", args)
	if err != nil {
		t.Fatal(err)
	}
	id := out.(map[string]any)["memberId"].(string)
	waitFor(t, "the member to start", func() bool { c := prov.conn(id); return c != nil && len(c.messages()) == 1 })
	return id
}

func setRoleAgents(t *testing.T, a *App, roleID string, picks ...agentpick.Pick) {
	t.Helper()
	role, _ := orchestrators.FindRole(a.orchestratorRoleLibrary(), roleID)
	role.Agents = picks
	if _, err := a.SaveCustomOrchestratorRole(role); err != nil {
		t.Fatal(err)
	}
}

func memberOf(a *App, orchestratorID, sessionID string) config.OrchestratorMemberMeta {
	m, _ := findOrchestratorMember(orchestratorByID(a, orchestratorID), sessionID)
	return m
}

func TestASessionBecomesAnOrchestrator(t *testing.T) {
	a, prov, h, _ := teamApp(t)
	args := map[string]any{"title": "Parser", "brief": "Make the parser fast."}

	// One that asks before each step can't give itself a team that doesn't.
	_ = a.submitPrompt("lead", "get a team on it")
	answers := make(chan error, 1)
	ask := func() { _, err := control.RunTool(h, "become_orchestrator", "lead", args); answers <- err }
	answer := func(decision string) error {
		waitFor(t, "the question", func() bool { return len(a.chat.Approvals("lead")) == 1 })
		if err := a.ChatRespondApproval("lead", a.chat.Approvals("lead")[0].ID, chat.ApprovalResponse{Decision: decision}); err != nil {
			t.Fatal(err)
		}
		return <-answers
	}
	go ask()
	if err := answer("deny"); err == nil || !strings.Contains(err.Error(), "said no") || len(a.ListOrchestrators()) != 0 {
		t.Fatalf("refused: %v", err)
	}
	go ask()
	if err := answer("allow"); err != nil {
		t.Fatal(err)
	}
	if _, err := control.RunTool(h, "become_orchestrator", "lead", args); err == nil {
		t.Fatal("once is enough")
	}
	before := prov.conn("lead")
	if before.closed {
		t.Fatal("not in the middle of its turn")
	}
	a.chat.SetWorking("lead", false)
	waitFor(t, "the lead", func() bool { c := prov.conn("lead"); return c != before && len(c.messages()) == 1 })
	opts := prov.opts["lead"]
	if got := prov.conn("lead").messages()[0]; !strings.Contains(got, "now the lead") || !strings.Contains(got, "Make the parser fast.") {
		t.Fatalf("told %q", got)
	}
	if !strings.Contains(opts.Instructions, "Which agents they run on") || !opts.NewInstructions || opts.ResumeID != "conv-1" || opts.PermissionMode != chat.ModeAuto || !opts.ReadOnly {
		t.Fatalf("started as %+v", opts)
	}
	o := a.ListOrchestrators()[0]
	if o.LeadSessionID != "lead" || o.Title != "Parser" || o.AdapterID != "fake" || o.Cwd != "" || len(o.RoleIDs) < 2 {
		t.Fatalf("orchestrator %+v", o)
	}
	waitFor(t, "it to settle", func() bool { return !isMoving("lead") })
}

func TestTheUserTurnsAChatIntoAnOrchestrator(t *testing.T) {
	a, prov, _, _ := teamApp(t)
	o, err := a.PromoteToOrchestrator("lead", "")
	if err != nil || o.Title != "Fix the parser" || !strings.Contains(o.Brief, "Fix the parser") {
		t.Fatalf("%+v %v", o, err)
	}
	waitFor(t, "the lead", func() bool { c := prov.conn("lead"); return !isMoving("lead") && c != nil && len(c.messages()) == 1 })
	if _, err := a.PromoteToOrchestrator("lead", "again"); err == nil {
		t.Fatal("it is one")
	}
}

func TestRolesRunOnWhatTheUserSet(t *testing.T) {
	a, prov, h, _ := teamApp(t)
	oid := promote(t, a, prov, h)
	setRoleAgents(t, a, "builtin-builder", agentpick.Pick{AdapterID: "codex", Model: "big"}, agentpick.Pick{AdapterID: "gemini"})

	// Theirs to decide: the lead picks only among those.
	if _, err := control.RunTool(h, "team_hire", "lead", map[string]any{"role": "builder", "title": "x", "charter": "y", "agent": "fake"}); err == nil || !strings.Contains(err.Error(), "codex (big), or gemini") {
		t.Fatalf("err %v", err)
	}
	id := hire(t, a, prov, h, map[string]any{"role": "builder"})
	if got := memberOf(a, oid, id); got.AdapterID != "codex" || prov.opts[id].Model != "big" {
		t.Fatalf("on %+v, model %q", got, prov.opts[id].Model)
	}
	// Any other role is the lead's call, and its own agent when it makes none.
	tester := hire(t, a, prov, h, map[string]any{"role": "tester", "agent": "gemini", "model": "quick"})
	if got := memberOf(a, oid, tester); got.AdapterID != "gemini" || prov.opts[tester].Model != "quick" {
		t.Fatalf("on %+v", got)
	}
	if got := memberOf(a, oid, hire(t, a, prov, h, map[string]any{"role": "reviewer"})); got.AdapterID != "fake" {
		t.Fatalf("on %+v", got)
	}
	// The lead's role too, unless the user picks for this one.
	setRoleAgents(t, a, orchestrators.LeadRoleID, agentpick.Pick{AdapterID: "gemini"})
	if pick, err := a.leadPick(agentpick.Pick{}, leadRole(a.orchestratorRoleLibrary())); err != nil || pick.AdapterID != "gemini" {
		t.Fatalf("lead on %+v, %v", pick, err)
	}
	if pick, err := a.leadPick(agentpick.Pick{AdapterID: "codex"}, leadRole(a.orchestratorRoleLibrary())); err != nil || pick.AdapterID != "codex" {
		t.Fatalf("lead on %+v, %v", pick, err)
	}
}

func TestATeamDealsWithAMemberThatCantGoOn(t *testing.T) {
	a, prov, h, _ := teamApp(t)
	oid := promote(t, a, prov, h)
	setRoleAgents(t, a, "builtin-builder", agentpick.Pick{AdapterID: "codex"}, agentpick.Pick{AdapterID: "gemini"})
	id := hire(t, a, prov, h, map[string]any{"role": "builder"})
	reset := time.Now().Add(time.Hour).UnixMilli()

	// The next one the user listed takes over, and the lead only hears of it.
	runOut(a, id, &chat.UsageLimit{ResetsAt: reset})
	waitFor(t, "the fallback", func() bool {
		return memberOf(a, oid, id).AdapterID == "gemini" && strings.Contains(strings.Join(prov.conn(id).messages(), ""), "taking this work over")
	})
	if got := reportTo(t, a, prov, "lead", 2); !strings.HasPrefix(got, "[Team note · builder · the lexer]") || !strings.Contains(got, "Nothing for you to do") {
		t.Fatalf("lead told %q", got)
	}
	if resumeOf(a, id) != nil || memberOf(a, oid, id).State != orchestrators.MemberActive {
		t.Fatal("it is at work again")
	}
	a.chat.SetWorking("lead", false)

	// Nobody is left on the list: the lead decides, and waiting is one way.
	runOut(a, id, &chat.UsageLimit{ResetsAt: reset})
	got := reportTo(t, a, prov, "lead", 3)
	if !strings.HasPrefix(got, "[Team blocked · ") || !strings.Contains(got, "carry on by myself") || strings.Contains(got, "team_reassign") {
		t.Fatalf("lead told %q", got)
	}
	if resumeOf(a, id) == nil || memberOf(a, oid, id).State != orchestrators.MemberActive {
		t.Fatal("it waits for the reset")
	}
	a.chat.SetWorking("lead", false)

	// Its lead gives a member with no list another agent.
	setRoleAgents(t, a, "builtin-builder")
	a.health().Works("codex")
	tester := hire(t, a, prov, h, map[string]any{"role": "tester", "agent": "codex"})
	a.chat.UpsertItem(tester, chat.Item{Kind: "notice", ID: "boom", Tone: "error", Text: "It broke."})
	a.chat.SetWorking(tester, false)
	if got := reportTo(t, a, prov, "lead", 4); !strings.Contains(got, "It broke.") || !strings.Contains(got, "one of fake") && !strings.Contains(got, "message me") {
		t.Fatalf("lead told %q", got)
	}
	if memberOf(a, oid, tester).State != orchestrators.MemberBlocked {
		t.Fatal("nothing starts it again by itself")
	}
	a.health().Works("gemini")
	if _, err := control.RunTool(h, "team_reassign", id, map[string]any{"memberId": tester, "agent": "gemini"}); err == nil {
		t.Fatal("not its to reassign")
	}
	if _, err := control.RunTool(h, "team_reassign", "lead", map[string]any{"memberId": tester, "agent": "gemini", "prompt": "Take it from here."}); err != nil {
		t.Fatal(err)
	}
	waitFor(t, "the new agent", func() bool {
		m := prov.conn(tester).messages()
		return len(m) == 1 && strings.Contains(m[0], "Take it from here.")
	})
	if m := memberOf(a, oid, tester); m.AdapterID != "gemini" || m.State != orchestrators.MemberActive {
		t.Fatalf("member %+v", m)
	}
}

func TestALeadWaitsOutItsLimitAcrossARestart(t *testing.T) {
	a, prov, h, _ := teamApp(t)
	oid := promote(t, a, prov, h)
	_ = a.submitPrompt("lead", "carry on")
	runOut(a, "lead", &chat.UsageLimit{ResetsAt: time.Now().Add(time.Hour).UnixMilli()})
	waitFor(t, "the wait", func() bool { return resumeOf(a, "lead") != nil })
	waitFor(t, "the wait on the record", func() bool {
		log := a.ListOrchestratorMessages(oid)
		return log[len(log)-1].Kind == orchestrators.MessageKindBlocked
	})

	_ = a.store.Update(func(cfg *config.AppConfig) { orchestrators.PauseAtLaunch(cfg) })
	if due := a.limitsDue(time.Now().Add(2 * time.Hour)); len(due) != 1 {
		t.Fatalf("due %v", due)
	}
	if err := a.resumeAfterLimit("lead"); err != nil || orchestratorByID(a, oid).Status != orchestrators.StatusActive {
		t.Fatalf("it brings its orchestrator back: %v", err)
	}
	// Paused by the user, nobody starts again meanwhile.
	runOut(a, "lead", &chat.UsageLimit{ResetsAt: time.Now().Add(time.Hour).UnixMilli()})
	waitFor(t, "the wait", func() bool { return resumeOf(a, "lead") != nil })
	if err := a.PauseOrchestrator(oid); err != nil || resumeOf(a, "lead") != nil {
		t.Fatalf("paused, and still waiting: %v", err)
	}
}

func TestALeadTakesItsTeamToAWorktree(t *testing.T) {
	a, prov, h, repo := teamApp(t)
	oid := promote(t, a, prov, h)
	stays := hire(t, a, prov, h, map[string]any{"role": "tester"})
	goes := hire(t, a, prov, h, map[string]any{"role": "builder"})
	at := func(id string) string { m, _ := a.sessionMeta(id); return m.Cwd }
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Sessions {
			if cfg.Sessions[i].AgentSessionID == "" {
				cfg.Sessions[i].AgentCLI, cfg.Sessions[i].AgentSessionID = "fake", "conv-"+cfg.Sessions[i].ID
			}
		}
	})

	// A member takes only its own work, and its lead is told where.
	if _, err := control.RunTool(h, "switch_to_worktree", stays, map[string]any{"branch": "side"}); err != nil {
		t.Fatal(err)
	}
	a.chat.SetWorking(stays, false)
	waitFor(t, "the member's move", func() bool { return at(stays) != repo && !isMoving(stays) })
	if got := reportTo(t, a, prov, "lead", 2); !strings.Contains(got, "branch side") {
		t.Fatalf("lead told %q", got)
	}
	if orchestratorByID(a, oid).Cwd != "" {
		t.Fatal("the team is where it was")
	}
	side := at(stays)

	if _, err := control.RunTool(h, "switch_to_worktree", "lead", map[string]any{"branch": "team"}); err != nil {
		t.Fatal(err)
	}
	a.chat.SetWorking("lead", false)
	a.chat.SetWorking(goes, false)
	waitFor(t, "the team's move", func() bool {
		return at("lead") != repo && at(goes) == at("lead") && !isMoving(goes) && !isMoving("lead")
	})
	if at(stays) != side || orchestratorByID(a, oid).Cwd != at("lead") {
		t.Fatalf("one at %s, orchestrator at %s", at(stays), orchestratorByID(a, oid).Cwd)
	}
	if got := prov.opts[goes].Cwd; got != at("lead") {
		t.Fatalf("started in %s", got)
	}
	if id := hire(t, a, prov, h, map[string]any{"role": "reviewer"}); at(id) != at("lead") {
		t.Fatal("whoever is hired next starts there")
	}
}
