package main

import (
	"strings"
	"testing"
	"time"

	"qterm/internal/agentcli/core"
	"qterm/internal/agentpick"
	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/delegation"
	"qterm/internal/project"
	ptymgr "qterm/internal/pty"
)

// taskApp is an app with a session at work in the chat view, ready to delegate.
func taskApp(t *testing.T) (*App, *fakeProvider) {
	t.Helper()
	lead := chatSession("lead")
	lead.Name, lead.ProjectID, lead.Cwd = "Fix the parser", "p1", t.TempDir()
	a, prov := limitApp(t, lead)
	a.pty = ptymgr.NewManager("/bin/sh", nil, nil)
	t.Cleanup(a.pty.CloseAll)
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Projects = []config.ProjectMeta{{ID: "p1", Name: "Core", Path: lead.Cwd}}
	})
	a.projects = project.NewService(a.store)
	a.tasks.delay = 20 * time.Millisecond
	a.askLimitReset = func(string) int64 { return 0 }
	a.startDelegation()
	return a, prov
}

func delegate(t *testing.T, a *App, prov *fakeProvider, from string) string {
	t.Helper()
	meta, _ := a.sessionMeta(from)
	dto, err := a.delegateTask(taskInput{
		From: meta, Task: "Review the diff", Title: "Review", Pick: agentpick.Pick{AdapterID: "fake"},
		Place: spawnPlace{projectID: "p1", cwd: meta.Cwd},
	})
	if err != nil {
		t.Fatal(err)
	}
	waitFor(t, "the task to reach its agent", func() bool { c := prov.conn(dto.ID); return c != nil && len(c.messages()) == 1 })
	return dto.ID
}

func taskOf(a *App, id string) config.DelegatedTask {
	meta, _ := a.sessionMeta(id)
	if meta.Delegated == nil {
		return config.DelegatedTask{}
	}
	return *meta.Delegated
}

// say has a session's agent reply and end its turn.
func say(a *App, id, text string) {
	a.chat.UpsertItem(id, chat.Item{Kind: "assistant", ID: "r-" + text, Text: text})
	a.chat.SetWorking(id, false)
}

func reportTo(t *testing.T, a *App, prov *fakeProvider, id string, n int) string {
	t.Helper()
	waitFor(t, "a report", func() bool { c := prov.conn(id); return c != nil && len(c.messages()) >= n })
	return prov.conn(id).messages()[n-1]
}

func TestATaskReportsBackToWhoGaveIt(t *testing.T) {
	a, prov := taskApp(t)
	a.chat.SyncMeta("lead", chat.ModeAcceptEdits, "", "")
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.ChatDefaults = map[string]config.ChatChoices{"fake": {PermissionMode: chat.ModeAuto, Model: "m1"}}
	})
	id := delegate(t, a, prov, "lead")
	meta, _ := a.sessionMeta(id)
	if meta.ParentSessionID != "lead" || !meta.NameLocked || taskOf(a, id).Status != delegation.Working {
		t.Fatalf("task session %+v", meta)
	}
	if o := prov.opts[id]; o.PermissionMode != chat.ModeAcceptEdits || o.Model != "m1" {
		t.Fatalf("it runs as its caller does, on what the user last chose: %+v", o)
	}
	if got := prov.conn(id).messages()[0]; !strings.HasPrefix(got, "[Task from session · Fix the parser · id lead]\n\nReview the diff") {
		t.Fatalf("task %q", got)
	}
	if a.turnIsNews(id, "x") {
		t.Fatal("its turns are for the session that gave it")
	}

	// It hands part of it on, and its own turn ending is not the end of it.
	sub := delegate(t, a, prov, id)
	say(a, id, "Waiting for the review.")
	time.Sleep(60 * time.Millisecond)
	if taskOf(a, id).Status != delegation.Working {
		t.Fatal("it still waits for its own")
	}
	say(a, sub, "All fine.")
	if got := reportTo(t, a, prov, id, 2); !strings.HasPrefix(got, "[Delegated task done · Review · id "+sub+"]\n\nAll fine.") {
		t.Fatalf("report %q", got)
	}
	say(a, id, "**Two** bugs.")
	if got := reportTo(t, a, prov, "lead", 1); !strings.Contains(got, "**Two** bugs.") {
		t.Fatalf("report %q", got)
	}
	if d := taskOf(a, id); d.Status != delegation.Done || d.Summary != "Two bugs." || d.EndedAt == 0 {
		t.Fatalf("status %+v", d)
	}
	// Over with, it is the user's to go on in, and nobody hears.
	_, _ = a.ChatSend(id, "and?", nil)
	say(a, id, "More.")
	time.Sleep(60 * time.Millisecond)
	if n := len(prov.conn("lead").messages()); n != 1 {
		t.Fatalf("lead heard %d", n)
	}
	// A follow-up from the one that gave it is at work for them again.
	h := &controlHost{app: a}
	if err := h.SendPrompt("lead", id, "check the tests"); err != nil || taskOf(a, id).Status != delegation.Working {
		t.Fatalf("follow-up: %v, %+v", err, taskOf(a, id))
	}
	// Stopped by them, there is nothing to tell them.
	if err := h.InterruptSession("lead", id); err != nil || taskOf(a, id).Status != delegation.Stopped {
		t.Fatalf("stop: %v, %+v", err, taskOf(a, id))
	}
}

func TestATaskThatCantGoOnSaysWhy(t *testing.T) {
	a, prov := taskApp(t)
	id := delegate(t, a, prov, "lead")
	reset := time.Now().Add(time.Hour).UnixMilli()
	runOut(a, id, &chat.UsageLimit{ResetsAt: reset})
	got := reportTo(t, a, prov, "lead", 1)
	if !strings.HasPrefix(got, "[Delegated task held up · ") || !strings.Contains(got, "carries on by itself") || !strings.Contains(got, "reassign_task") {
		t.Fatalf("report %q", got)
	}
	if taskOf(a, id).Status != delegation.Working || resumeOf(a, id) == nil {
		t.Fatal("held up is not over")
	}
	lead, _ := a.sessionMeta("lead")
	if err := a.taskRefusal(lead, "fake"); err == nil {
		t.Fatal("that agent would only fail again")
	}

	a.chat.SetWorking("lead", false)

	// Another agent takes it over, conversation and all.
	_ = a.submitPrompt(id, "one more thing")
	a.chatProviderFor = func(string) (core.ChatProvider, bool) { return prov, true }
	h := &controlHost{app: a}
	if _, err := control.RunTool(h, "reassign_task", "someone", map[string]any{"taskId": id, "agent": "other"}); err == nil {
		t.Fatal("not theirs to reassign")
	}
	meta, _ := a.sessionMeta(id)
	if err := a.reassignAgent(meta, agentpick.Pick{AdapterID: "other", Model: "big"}, ""); err != nil {
		t.Fatal(err)
	}
	after, _ := a.sessionMeta(id)
	if after.AdapterID != "other" || after.LimitResume != nil || a.chat.HasQueued(id) {
		t.Fatalf("session %+v", after)
	}
	waitFor(t, "the new agent", func() bool { return prov.opts[id].Model == "big" && len(prov.conn(id).messages()) == 1 })
	if got := prov.conn(id).messages()[0]; !strings.Contains(got, "taking this work over") || !strings.Contains(got, "one more thing") {
		t.Fatalf("told %q", got)
	}
	a.chat.UpsertItem(id, chat.Item{Kind: "notice", ID: "boom", Tone: "error", Text: "It broke."})
	a.chat.SetWorking(id, false)
	if got := reportTo(t, a, prov, "lead", 2); !strings.HasPrefix(got, "[Delegated task failed · ") || !strings.Contains(got, "It broke.") {
		t.Fatalf("report %q", got)
	}
}

func TestATaskTheUserStopsOrCloses(t *testing.T) {
	a, prov := taskApp(t)
	id := delegate(t, a, prov, "lead")
	_ = a.ChatInterrupt(id)
	a.chat.SetWorking(id, false)
	if got := reportTo(t, a, prov, "lead", 1); !strings.HasPrefix(got, "[Delegated task stopped · ") || !strings.Contains(got, "The user stopped it") {
		t.Fatalf("report %q", got)
	}
	a.chat.SetWorking("lead", false)
	closed := delegate(t, a, prov, "lead")
	if err := a.KillSession(closed); err != nil {
		t.Fatal(err)
	}
	if got := reportTo(t, a, prov, "lead", 2); !strings.Contains(got, "Its session was closed") {
		t.Fatalf("report %q", got)
	}
	// Closed along with the one that gave it, nobody is left to tell.
	last := delegate(t, a, prov, "lead")
	if err := a.KillSession("lead"); err != nil {
		t.Fatal(err)
	}
	time.Sleep(60 * time.Millisecond)
	if _, ok := a.sessionMeta(last); ok {
		t.Fatal("a task closes with its caller")
	}
}

func TestDelegationHasAnEnd(t *testing.T) {
	a, prov := taskApp(t)
	id := "lead"
	for range taskMaxDepth {
		id = delegate(t, a, prov, id)
	}
	meta, _ := a.sessionMeta(id)
	if err := a.taskRefusal(meta, "fake"); err == nil {
		t.Fatal("deep enough")
	}
	// The agents went with the app.
	a.startDelegation()
	if d := taskOf(a, id); d.Status != delegation.Stopped || d.Summary == "" {
		t.Fatalf("after a restart %+v", d)
	}
}
