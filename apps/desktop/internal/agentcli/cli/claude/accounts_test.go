package claude

import (
	"os"
	"path/filepath"
	"testing"

	"qterm/internal/agentcli/core"
)

func TestAnAccountGetsWhatTheUserSetUpAndNotTheLogin(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	dir := filepath.Join(home, "account")
	if err := os.MkdirAll(dir, 0o700); err != nil {
		t.Fatal(err)
	}
	own := func(text string) {
		if err := os.WriteFile(filepath.Join(home, userJSONName), []byte(text), 0o600); err != nil {
			t.Fatal(err)
		}
		if err := syncUserJSON(dir); err != nil {
			t.Fatal(err)
		}
	}
	read := func() map[string]any { return core.ReadJSONObject(filepath.Join(dir, userJSONName)) }
	servers := func() map[string]any { return object(read()["mcpServers"]) }
	project := func() map[string]any { return object(object(read()["projects"])["/p"]) }

	own(`{"oauthAccount":{"emailAddress":"me"},"userID":"u","hasCompletedOnboarding":true,"mcpServers":{"a":{"command":"a"},"b":{"command":"b"}},
		"projects":{"/p":{"hasTrustDialogAccepted":true,"lastCost":3,"allowedTools":[]},"/q":{"hasTrustDialogAccepted":false}}}`)
	got := read()
	if got["oauthAccount"] != nil || got["userID"] != nil {
		t.Errorf("the login came along: %v", got)
	}
	if got["hasCompletedOnboarding"] != true || len(servers()) != 2 || project()["hasTrustDialogAccepted"] != true || project()["lastCost"] != nil {
		t.Errorf("brought over: %v", got)
	}

	// What the account added stays; what the user took out goes.
	doc := read()
	object(doc["mcpServers"])["mine"] = map[string]any{"command": "m"}
	doc["oauthAccount"] = map[string]any{"emailAddress": "other"}
	if err := writeJSON(filepath.Join(dir, userJSONName), doc); err != nil {
		t.Fatal(err)
	}
	own(`{"mcpServers":{"b":{"command":"b2"}},"projects":{"/p":{}}}`)
	if s := servers(); s["a"] != nil || s["mine"] == nil || object(s["b"])["command"] != "b2" {
		t.Errorf("servers: %v", s)
	}
	if project()["hasTrustDialogAccepted"] != nil {
		t.Errorf("trust taken back stayed: %v", project())
	}
	if object(read()["oauthAccount"])["emailAddress"] != "other" {
		t.Error("the account lost its login")
	}
	if _, err := os.Stat(filepath.Join(dir, userJSONName+".lock")); err == nil {
		t.Error("the lock was left behind")
	}
}
