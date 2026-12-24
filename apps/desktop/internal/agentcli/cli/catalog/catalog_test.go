package catalog

import (
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"

	"qterm/internal/agentcli/core"
)

func TestTableIsWellFormed(t *testing.T) {
	idRE := regexp.MustCompile(`^[a-z0-9-]+$`)
	seen := map[string]bool{}
	for _, s := range table {
		if !idRE.MatchString(s.ID) || seen[s.ID] {
			t.Errorf("bad or repeated id %q", s.ID)
		}
		seen[s.ID] = true
		if s.Name == "" || s.Description == "" || !strings.HasPrefix(s.Homepage, "https://") || len(s.Bins) == 0 {
			t.Errorf("%s is missing something", s.ID)
		}
		if s.Install == "" && s.Npm != "" {
			t.Errorf("%s is on npm but has no install command", s.ID)
		}
		if s.ACP != nil && s.Chat != nil {
			t.Errorf("%s has two chats", s.ID)
		}
		if strings.Contains(s.Description, "—") {
			t.Errorf("%s has an em dash", s.ID)
		}
	}
}

func find(t *testing.T, id string) core.Adapter {
	t.Helper()
	for _, a := range Adapters() {
		if a.ID() == id {
			return a
		}
	}
	t.Fatalf("no %s", id)
	return nil
}

func TestFeaturesFollowTheEntry(t *testing.T) {
	cases := []struct {
		id             string
		chat, appTools bool
		signIn         string
	}{
		{"opencode", true, true, "opencode auth login"},
		{"kimi", true, true, "kimi"},
		{"pi", true, false, "pi"},
		{"aider", false, false, ""},
	}
	for _, c := range cases {
		info := core.InfoOf(find(t, c.id))
		if info.Features.Chat != c.chat || info.Features.AppTools != c.appTools || info.SignInCommand != c.signIn || info.Integrated {
			t.Errorf("%s: %+v", c.id, info)
		}
		if _, ok := core.AsChatter(find(t, c.id)); ok != c.chat {
			t.Errorf("%s chat provider = %v", c.id, ok)
		}
	}
}

func TestLaunchCommand(t *testing.T) {
	t.Setenv("PATH", t.TempDir())
	a := find(t, "kiro").(adapter)
	got, err := a.LaunchCommand(core.LaunchOptions{ExtraArgs: "--trust-all"})
	if err != nil || got != "kiro-cli chat --tui --trust-all" {
		t.Fatalf("%q %v", got, err)
	}
}

func TestToolsComeFromTheEntry(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	skill := filepath.Join(home, ".config/opencode/skills/deploy")
	if err := os.MkdirAll(skill, 0o755); err != nil {
		t.Fatal(err)
	}
	_ = os.WriteFile(filepath.Join(skill, "SKILL.md"), []byte("---\nname: deploy\n---\n"), 0o644)
	a := find(t, "opencode").(adapter)
	if err := a.MCP().SaveMCP(core.MCPEdit{Name: "fs", Server: core.MCPServer{Command: "npx", Args: []string{"fs"}}}); err != nil {
		t.Fatal(err)
	}
	items, err := a.ListTools()
	if err != nil || len(items) != 2 || items[1].MCP.Command != "npx" {
		t.Fatalf("%+v %v", items, err)
	}
	if caps := a.ToolsCaps(); !slices.Equal(caps.Kinds, []core.ToolKind{core.ToolKindSkill, core.ToolKindMCP}) || caps.MCPStatus {
		t.Fatalf("%+v", caps)
	}
	if _, ok := core.AsMCPManager(find(t, "aider")); ok {
		t.Fatal("aider has no MCP servers to manage")
	}
	if caps := find(t, "aider").(adapter).ToolsCaps(); caps.List {
		t.Fatalf("%+v", caps)
	}
}

func TestCopilotLogin(t *testing.T) {
	cases := map[string]map[string]any{
		"":     {},
		"ann":  {"lastLoggedInUser": "ann"},
		"bo":   {"last_logged_in_user": map[string]any{"host": "github.com", "login": "bo"}},
		"cleo": {"logged_in_users": []any{map[string]any{"login": "cleo"}}},
	}
	for want, doc := range cases {
		if got := copilotLogin(doc); got != want {
			t.Errorf("got %q, want %q", got, want)
		}
	}
}
