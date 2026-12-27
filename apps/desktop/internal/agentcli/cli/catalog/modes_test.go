package catalog

import (
	"os"
	"path/filepath"
	"slices"
	"testing"

	"qterm/internal/chat"
)

// An agent's "auto" may mean it never asks. Only one known to review calls
// itself may stand for the app's auto.
func TestAutoIsNeverAnAgentsNoQuestionsMode(t *testing.T) {
	if len(defaultModes[chat.ModeAuto]) != 0 {
		t.Fatalf("auto by its name alone: %v", defaultModes[chat.ModeAuto])
	}
	reviews := map[string][]string{
		"kimi": {"yolo"}, "droid": {"auto-low"}, "goose": {"smart_approve"}, "qwen-code": {"auto"}, "qoder-cn": {"auto"},
	}
	for _, s := range table {
		if s.ACP == nil {
			continue
		}
		if got := s.ACP.Modes[chat.ModeAuto]; !slices.Equal(got, reviews[s.ID]) {
			t.Errorf("%s: auto is %v", s.ID, got)
		}
		for mode := range s.ACP.Modes {
			if !slices.Contains(chat.ModeOrder, mode) {
				t.Errorf("%s: no mode %q", s.ID, mode)
			}
		}
	}
}

func TestAskFirstLeavesTheUsersRulesAlone(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("OPENCODE_CONFIG_CONTENT", "")
	project := filepath.Join(home, "code", "app")
	write := func(path, text string) {
		t.Helper()
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(text), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	asks := func() bool { return opencodeAsks(project)["OPENCODE_CONFIG_CONTENT"] == askFirstRules }
	write(filepath.Join(project, "opencode.json"), `{"model":"x"}`)
	write(filepath.Join(project, "config.json"), `{"permissions": "someone else's"}`)
	if !asks() {
		t.Fatal("told to ask where the user has no rules")
	}
	for _, path := range []string{
		filepath.Join(home, "code", ".opencode", "opencode.jsonc"),
		filepath.Join(home, ".config", "opencode", "config.json"),
	} {
		write(path, "{\n  // mine\n  \"permission\": {\"bash\": \"deny\"}\n}")
		if asks() {
			t.Errorf("%s has rules of the user's own", path)
		}
		_ = os.Remove(path)
	}
	t.Setenv("OPENCODE_CONFIG_CONTENT", "{}")
	if opencodeAsks(project) != nil {
		t.Error("the user's own inline config is replaced")
	}
}
