package config

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

// savedBy26 is a config as 2.6.0 wrote it, with every kind of automation in it.
func savedBy26(t *testing.T) (path string, raw []byte) {
	t.Helper()
	raw, err := os.ReadFile("testdata/config-2.6.0.json")
	if err != nil {
		t.Fatal(err)
	}
	path = filepath.Join(t.TempDir(), "config.json")
	if err := os.WriteFile(path, raw, 0o644); err != nil {
		t.Fatal(err)
	}
	return path, raw
}

func open(t *testing.T, path string) *Store {
	t.Helper()
	s := NewTestStore(path)
	t.Cleanup(s.Close)
	if err := s.Load(); err != nil {
		t.Fatal(err)
	}
	return s
}

func readDoc(t *testing.T, path string) map[string]any {
	t.Helper()
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	doc, err := decodeDoc(raw)
	if err != nil {
		t.Fatal(err)
	}
	return doc
}

func TestAutomationsBecomeSchedules(t *testing.T) {
	path, raw := savedBy26(t)
	note := filepath.Join(filepath.Dir(path), "relaunch.json")
	if err := os.WriteFile(note, []byte(`{"tabs":{"splitTree":{"sessionId":"qterm-automation:a1"}}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	s := open(t, path)
	cfg := s.Get()

	if len(cfg.Schedules) != 5 || cfg.DataVersion != len(migrations) {
		t.Fatalf("%d schedules, version %d", len(cfg.Schedules), cfg.DataVersion)
	}
	nightly := cfg.Schedules[1]
	if nightly.Timing.Expr != "0 9 * * 1-5" || nightly.RunCount != 41 || len(nightly.Runs) != 2 || nightly.Chat.Model != "big" {
		t.Fatalf("nightly %+v", nightly)
	}
	if cfg.Schedules[0].Timing.EveryMinutes != 30 || *cfg.Schedules[0].ExpiresAt != 4102444800000 || cfg.Schedules[4].ArchivedAt == 0 {
		t.Fatalf("schedules %+v", cfg.Schedules)
	}
	if cfg.Sessions[1].CreatedBy != "schedule" || cfg.Sessions[0].CreatedBy != "" {
		t.Fatalf("sessions %+v", cfg.Sessions)
	}
	if tab := "qterm-schedule:" + nightly.ID; cfg.Layouts["p1"].Children[0].SessionID != tab || cfg.Layouts["p1"].Children[0].Tabs[1] != tab {
		t.Fatalf("layout %+v", cfg.Layouts["p1"])
	}
	if cfg.Keybindings["newSchedule"][0].Key != "j" || len(cfg.Keybindings) != 2 {
		t.Fatalf("keys %+v", cfg.Keybindings)
	}
	if kept, _ := os.ReadFile(note); !strings.Contains(string(kept), `"qterm-schedule:a1"`) {
		t.Fatalf("relaunch note %s", kept)
	}
	if kept, _ := os.ReadFile(copyPath(path)); string(kept) != string(raw) {
		t.Fatal("the file as it was isn't kept beside it")
	}

	// Nothing but the names changed in what is saved.
	if err := s.SaveNow(); err != nil {
		t.Fatal(err)
	}
	renamed := strings.NewReplacer(
		`"automations":`, `"schedules":`, `"schedule":`, `"timing":`, `"createdBy": "automation"`, `"createdBy": "schedule"`,
		"qterm-automation:", "qterm-schedule:", "newAutomation", "newSchedule",
	).Replace(string(raw))
	want, err := decodeDoc([]byte(renamed))
	if err != nil {
		t.Fatal(err)
	}
	got := readDoc(t, path)
	for key := range want {
		if !reflect.DeepEqual(got[key], want[key]) {
			t.Errorf("%s: got %v want %v", key, got[key], want[key])
		}
	}
}

func TestSavedDataIsMigratedBeforeItIsRead(t *testing.T) {
	path, raw := savedBy26(t)
	MigrateSaved(filepath.Dir(path))
	if doc := readDoc(t, path); len(objects(doc["schedules"])) != 5 || doc["automations"] != nil {
		t.Fatalf("saved %v", doc)
	}
	if n := len(open(t, path).Get().Schedules); n != 5 {
		t.Fatalf("%d schedules", n)
	}
	if kept, _ := os.ReadFile(copyPath(path)); string(kept) != string(raw) {
		t.Fatal("the copy was made over")
	}
	MigrateSaved(t.TempDir()) // a first launch has nothing there
}

func TestMigrationsRunOnce(t *testing.T) {
	path, _ := savedBy26(t)
	if err := open(t, path).SaveNow(); err != nil {
		t.Fatal(err)
	}
	if err := os.Remove(copyPath(path)); err != nil {
		t.Fatal(err)
	}
	if n := len(open(t, path).Get().Schedules); n != 5 {
		t.Fatalf("%d schedules the second time", n)
	}
	if _, err := os.Stat(copyPath(path)); err == nil {
		t.Fatal("nothing was due, but a copy was made")
	}
}

func TestSchedulesAlreadyThereWin(t *testing.T) {
	doc := map[string]any{
		"schedules":   []any{map[string]any{"id": "a", "name": "new"}},
		"automations": []any{map[string]any{"id": "a", "name": "old"}, map[string]any{"id": "b", "schedule": "x"}},
	}
	if err := automationsAreSchedules(doc, t.TempDir()); err != nil {
		t.Fatal(err)
	}
	got := objects(doc["schedules"])
	if len(got) != 2 || got[0]["name"] != "new" || got[1]["timing"] != "x" {
		t.Fatalf("got %+v", got)
	}
}

func TestAFailedStepLosesNothing(t *testing.T) {
	path, raw := savedBy26(t)
	for _, broken := range []func(doc map[string]any, dir string) error{
		func(doc map[string]any, _ string) error { delete(doc, "automations"); return errors.New("no") },
		func(doc map[string]any, _ string) error { delete(doc, "automations"); panic("no") },
	} {
		data, left := migrate(raw, path, []migration{{name: "broken", run: broken}})
		if string(data) != string(raw) || left["automations"] == nil || len(left) != 1 {
			t.Fatalf("left %v", left)
		}
	}

	// Saved as it was, and picked up by the version that gets it right.
	shipped := migrations
	migrations = []migration{{name: "broken", run: func(map[string]any, string) error { return errors.New("no") }}}
	s := NewTestStore(path)
	err := s.Load()
	_ = s.Update(func(cfg *AppConfig) { cfg.Theme = "dark" })
	s.Close()
	migrations = shipped
	if err != nil {
		t.Fatal(err)
	}
	if doc := readDoc(t, path); len(objects(doc["automations"])) != 5 || doc["theme"] != "dark" || doc["dataVersion"] != nil {
		t.Fatalf("saved %v", doc)
	}
	if cfg := open(t, path).Get(); len(cfg.Schedules) != 5 || cfg.Theme != "dark" {
		t.Fatalf("%d schedules after", len(cfg.Schedules))
	}
}

func TestANewerConfigKeepsItsVersionAndKeys(t *testing.T) {
	path := filepath.Join(t.TempDir(), "config.json")
	if err := os.WriteFile(path, []byte(`{"dataVersion": 99, "theme": "dark", "fromLater": {"a": 1}}`), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := open(t, path).SaveNow(); err != nil {
		t.Fatal(err)
	}
	doc := readDoc(t, path)
	if doc["dataVersion"] != json.Number("99") || doc["fromLater"] == nil || doc["theme"] != "dark" {
		t.Fatalf("saved %v", doc)
	}
}

func TestAFirstLaunchHasNothingToMigrate(t *testing.T) {
	path := filepath.Join(t.TempDir(), "config.json")
	s := open(t, path)
	if err := s.SaveNow(); err != nil {
		t.Fatal(err)
	}
	if doc := readDoc(t, path); doc["dataVersion"] == nil {
		t.Fatal("saved without a version")
	}
	if _, err := os.Stat(copyPath(path)); err == nil {
		t.Fatal("a copy of nothing")
	}
}

func TestActivityArtThatWasOnStaysPicked(t *testing.T) {
	manifest := func(contributes string) string { return `{"contributes": {` + contributes + `}}` }
	for name, c := range map[string]struct{ record, manifest, want string }{
		"on":          {`"enabled": true`, manifest(`"orbs": {"states": {"idle": "a.svg"}}`), "extension:pixel"},
		"off":         {`"enabled": false`, manifest(`"orbs": {"states": {"idle": "a.svg"}}`), ""},
		"no orbs":     {`"enabled": true`, manifest(`"themes": []`), ""},
		"no manifest": {`"enabled": true`, "", ""},
	} {
		t.Run(name, func(t *testing.T) {
			dir := t.TempDir()
			folder := filepath.Join(dir, "app-extensions", "pixel")
			if err := os.MkdirAll(folder, 0o755); err != nil {
				t.Fatal(err)
			}
			if c.manifest != "" {
				if err := os.WriteFile(filepath.Join(folder, "qterm-extension.json"), []byte(c.manifest), 0o644); err != nil {
					t.Fatal(err)
				}
			}
			path := filepath.Join(dir, "config.json")
			if err := os.WriteFile(path, []byte(`{"dataVersion": 1, "appExtensions": [{"id": "pixel", `+c.record+`, "source": {"kind": "catalog"}}]}`), 0o644); err != nil {
				t.Fatal(err)
			}
			if got := open(t, path).Get().ActivityStyle; got != c.want {
				t.Fatalf("activity %q, want %q", got, c.want)
			}
		})
	}
}

func TestWorkersMoveToTheirBotsFolder(t *testing.T) {
	dir := t.TempDir()
	work := filepath.Join(dir, "bots", "b1", "work")
	var carried []string
	CarryConversation = func(adapterID, from, to, id string) bool {
		carried = append(carried, strings.Join([]string{adapterID, from, id}, " "))
		return id != "stuck" && to == work
	}
	t.Cleanup(func() { CarryConversation = nil })
	raw := `{
		"bots": [{"id": "b1", "lastPromptAt": 7, "name": "Scout"}],
		"sessions": [
			{"id": "w1", "projectId": "p1", "cwd": "/repo", "agentCli": "claude", "agentSessionId": "c1"},
			{"id": "w2", "projectId": "p1", "cwd": "/repo"},
			{"id": "w3", "projectId": "p1", "cwd": "/repo", "adapterId": "codex", "agentSessionId": "stuck"},
			{"id": "mine", "projectId": "p1", "cwd": "/repo"}],
		"botJobs": [
			{"id": "j1", "botId": "b1", "projectId": "p1", "cwd": "/wt", "sessionId": "w1"},
			{"id": "j2", "botId": "b1", "sessionId": "w2"}, {"id": "j3", "botId": "b1", "sessionId": "w3"},
			{"id": "j4", "botId": "gone", "sessionId": "mine"}],
		"archivedBotJobs": [{"id": "j5", "botId": "b1", "session": {"id": "w5", "projectId": "p1", "cwd": "/repo"}}]
	}`
	path := filepath.Join(dir, "config.json")
	if err := os.WriteFile(path, []byte(raw), 0o644); err != nil {
		t.Fatal(err)
	}
	cfg := open(t, path).Get()
	for i, want := range []string{work, work, "/repo", "/repo"} {
		if got := cfg.Sessions[i].Cwd; got != want {
			t.Errorf("%s works in %s, want %s", cfg.Sessions[i].ID, got, want)
		}
	}
	if cfg.Sessions[0].ProjectID != "" || cfg.Sessions[3].ProjectID != "p1" {
		t.Errorf("sessions %+v", cfg.Sessions)
	}
	if j := cfg.BotJobs[0]; j.ProjectID != "p1" || j.Cwd != "/wt" {
		t.Errorf("a job still says what it is about: %+v", j)
	}
	if got := cfg.ArchivedBotJobs[0].Session.Cwd; got != work {
		t.Errorf("put away in %s", got)
	}
	if len(carried) != 2 || carried[0] != "claude /repo c1" {
		t.Errorf("carried %q", carried)
	}
	if st, err := os.Stat(work); err != nil || !st.IsDir() {
		t.Error("the folder isn't there")
	}
}
