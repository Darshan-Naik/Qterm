package main

import (
	"encoding/json"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"testing"

	"qterm/internal/activity"
	"qterm/internal/appext"
	"qterm/internal/chat"
	"qterm/internal/config"
)

func TestChatItemsSeenNamesWhatWent(t *testing.T) {
	c := chatItemsSeen{chats: map[string]map[string]struct{}{}}
	c.saw("s", "a")
	c.saw("s", "b")
	c.saw("other", "x")
	got := c.gone("s", []chat.Item{{ID: "b"}, {ID: "c"}})
	if !slices.Equal(got, []string{"a"}) {
		t.Fatalf("gone %v", got)
	}
	// The snapshot is what it holds from now on.
	if got := c.gone("s", nil); len(got) != 2 {
		t.Fatalf("gone %v", got)
	}
	c.forget("other")
	if got := c.gone("other", nil); len(got) != 0 {
		t.Fatalf("gone %v", got)
	}
}

func TestBarStateKeepsTheLastWord(t *testing.T) {
	var s appextBarState
	s.note("x", "setLabel", map[string]any{"item": "a", "text": "1"})
	s.note("x", "setVisible", map[string]any{"item": "a", "visible": true})
	s.note("x", "openPanel", map[string]any{"panel": "p"})
	s.note("x", "setLabel", map[string]any{"item": "a", "text": "2"})
	all := s.all()
	if len(all) != 2 || all[0].params["text"] != "2" || all[1].action != "setVisible" {
		t.Fatalf("notes %+v", all)
	}
}

func extensionApp(t *testing.T) *appextCallbacks {
	t.Helper()
	store := config.NewTestStore(filepath.Join(t.TempDir(), "config.json"))
	t.Cleanup(store.Close)
	_ = store.Update(func(cfg *config.AppConfig) {
		cfg.Projects = []config.ProjectMeta{{ID: "p1", Name: "One", Path: "/one", Color: "#60a5fa"}}
		cfg.Sessions = []config.SessionMeta{
			{ID: "agent", Name: "Agent", ProjectID: "p1", Kind: "agent", AdapterID: "codex"},
			{ID: "shell", Name: "Shell", ProjectID: "p1"},
			{ID: "gone", Name: "Gone", ProjectID: "p1", Archived: true},
		}
		cfg.Bots = []config.BotMeta{{ID: "b1", Name: "Bo", Purpose: "Tidies", SessionID: "agent", Expression: &config.BotExpression{Mood: "happy", Until: 1}}}
		cfg.BotJobs = []config.BotJobMeta{{ID: "j1", BotID: "b1", Title: "Tidy", Status: "running", ProjectID: "p1"}}
	})
	return &appextCallbacks{app: &App{store: store}}
}

func TestExtensionsSeeAgentsAndShellsApart(t *testing.T) {
	c := extensionApp(t)
	if got := c.ListSessions(""); len(got) != 1 || got[0].ID != "agent" {
		t.Fatalf("sessions %+v", got)
	}
	if got, ok := c.GetSession("shell"); !ok || got.Name != "Shell" {
		t.Fatalf("session %+v", got)
	}
	if got := c.ListProjects(); got[0].Color != "#60a5fa" {
		t.Fatalf("projects %+v", got)
	}
}

func TestExtensionsAreToldWhatASessionIsAt(t *testing.T) {
	for _, c := range []struct {
		status activity.Status
		want   string
	}{
		{activity.StatusThinking, "thinking"},
		{activity.StatusEditing, "editing"},
		{activity.StatusRunning, "command"},
		{activity.StatusBackground, "background"},
		{activity.StatusActionRequired, ""},
		{activity.StatusTaskComplete, ""},
		{activity.StatusNone, ""},
	} {
		if got := appextDoing(activity.State{Status: c.status}); got != c.want {
			t.Errorf("%s: doing %q, want %q", c.status, got, c.want)
		}
	}
	// Said even when it is nothing: that it is there tells an extension it can count on it.
	raw, _ := json.Marshal(extensionApp(t).ListSessions("")[0])
	if !strings.Contains(string(raw), `"doing":""`) {
		t.Fatalf("session %s", raw)
	}
}

func TestExtensionBotsCarryTheirJobs(t *testing.T) {
	bot := extensionApp(t).ListBots()[0]
	want := []map[string]any{{"id": "j1", "title": "Tidy", "status": "running", "projectId": "p1"}}
	if bot["purpose"] != "Tidies" || bot["mood"] != nil || !reflect.DeepEqual(bot["jobs"], want) {
		t.Fatalf("bot %+v", bot)
	}
}

func TestExtensionChatOfATerminalSessionIsClosed(t *testing.T) {
	got, err := extensionApp(t).GetChat("agent")
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := json.Marshal(got)
	var out map[string]any
	_ = json.Unmarshal(raw, &out)
	if out["view"] != "cli" || out["status"] != "closed" || out["sessionId"] != "agent" {
		t.Fatalf("chat %s", raw)
	}
}

func TestExtensionsPausedIsSaved(t *testing.T) {
	c := extensionApp(t)
	p := &appextPersist{app: c.app}
	var _ appext.Persistence = p
	p.SetPaused(true)
	saved := config.NewTestStore(c.app.store.Path())
	defer saved.Close()
	if err := saved.Load(); err != nil || !saved.Get().ExtensionsPaused {
		t.Fatalf("not on disk: %v", err)
	}
}
