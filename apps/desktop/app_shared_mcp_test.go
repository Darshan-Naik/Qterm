package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"qterm/internal/agentcli"
	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/mcp"
	"qterm/internal/sharedmcp"
)

const theKey = "the-secret-key"

// sharedApp has one chat with Claude Code, in a home of its own where claude and
// codex only print what they are started with. Claude's also forgets a server
// it is asked to remove.
func sharedApp(t *testing.T) (a *App, home string) {
	t.Helper()
	meta := chatSession("c1")
	meta.AdapterID, meta.Cwd = "claude", t.TempDir()
	a, _ = newChatTestApp(t, meta)
	home, _ = os.UserHomeDir()
	bin := t.TempDir()
	write(t, filepath.Join(bin, "claude"), `#!/bin/sh
[ "$1 $2" = "mcp remove" ] && { [ -e "$HOME/refuse" ] && { echo "not today" >&2; exit 1; }; echo '{"kept":true,"mcpServers":{}}' > "$HOME/.claude.json"; exit 0; }
for a in "$@"; do printf '<%s>\n' "$a"; done
`)
	write(t, filepath.Join(bin, "codex"), "#!/bin/sh\nfor a in \"$@\"; do printf '<%s>\\n' \"$a\"; done\n")
	t.Setenv("PATH", bin+":/usr/bin:/bin")
	t.Setenv("SHELL", "/bin/sh")
	t.Cleanup(func() {
		// Checks run behind a save, and keep what they found in the folder.
		waitFor(t, "the checks", func() bool {
			s := a.sharedServers()
			s.mu.Lock()
			defer s.mu.Unlock()
			return len(s.checks) == 0
		})
	})
	return a, home
}

func write(t *testing.T, path, text string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(text), 0o755); err != nil {
		t.Fatal(err)
	}
}

// shareHTTP shares a server that answers nothing of use, with a key.
func shareHTTP(t *testing.T, a *App, name string) SharedMCPServer {
	t.Helper()
	web := httptest.NewServer(http.NotFoundHandler())
	t.Cleanup(web.Close)
	s, err := a.SaveSharedMCPServer("", name, core.MCPServer{Type: "http", URL: web.URL, Headers: map[string]string{"X-Key": theKey}})
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func namesIn(servers []map[string]any) string {
	var out []string
	for _, s := range servers {
		out = append(out, s["name"].(string))
	}
	return strings.Join(out, " ")
}

func TestAChatGetsTheSharedServers(t *testing.T) {
	a, home := sharedApp(t)
	if got := namesIn(a.acpMCPServers("c1")); got != "qterm" {
		t.Fatalf("with none shared it gets %q", got)
	}
	linear, files := shareHTTP(t, a, "My Linear"), shareHTTP(t, a, "files")
	servers := a.acpMCPServers("c1")
	if got := namesIn(servers); got != "qterm My_Linear files" {
		t.Fatalf("it gets %q", got)
	}
	// Only the way to this app's own binary.
	told, _ := json.Marshal(servers[1:])
	exe, _ := os.Executable()
	if strings.Contains(string(told), theKey) || strings.Contains(string(told), "http") ||
		servers[1]["command"] != exe || servers[1]["args"].([]any)[1] != linear.ID || len(servers[1]["env"].([]any)) != 1 {
		t.Fatalf("it is told %s", told)
	}
	// What the agent has under the same name itself is the one it keeps.
	write(t, filepath.Join(home, ".claude.json"), `{"mcpServers":{"my linear":{"command":"x"}}}`)
	if got := namesIn(a.acpMCPServers("c1")); got != "qterm files" {
		t.Fatalf("beside its own it gets %q", got)
	}
	meta, _ := a.sessionMeta("c1")
	write(t, filepath.Join(meta.Cwd, ".mcp.json"), `{"mcpServers":{"files":{"command":"x"}}}`)
	if got := namesIn(a.acpMCPServers("c1")); got != "qterm" {
		t.Fatalf("beside the project's it gets %q", got)
	}
	_ = os.Remove(filepath.Join(meta.Cwd, ".mcp.json"))
	if err := a.SetSharedMCPAgent(files.ID, "claude", false); err != nil {
		t.Fatal(err)
	}
	if got := namesIn(a.acpMCPServers("c1")); got != "qterm" {
		t.Fatalf("switched off, it gets %q", got)
	}
	if got := a.sharedLaunch("codex", ""); len(got) != 2 {
		t.Fatalf("another agent gets %d", len(got))
	}
}

func TestAPageIsNeverGivenAKey(t *testing.T) {
	a, _ := sharedApp(t)
	s, err := a.SaveSharedMCPServer("", "Files", core.MCPServer{Command: "true", Env: map[string]string{"KEY": theKey}})
	if err != nil {
		t.Fatal(err)
	}
	shareHTTP(t, a, "web")
	list, err := a.SharedMCPServers()
	if err != nil {
		t.Fatal(err)
	}
	if seen, _ := json.Marshal([]any{s, list}); strings.Contains(string(seen), theKey) || !strings.Contains(string(seen), `"env":{"KEY":""}`) || !strings.Contains(string(seen), `"headers":{"X-Key":""}`) || strings.Contains(string(seen), "null") {
		t.Fatalf("a page sees %s", seen)
	}
	// Sent back as it was given, it is as it was.
	if _, err := a.SaveSharedMCPServer(s.ID, "Files", core.MCPServer{Command: "true", Env: s.Env}); err != nil {
		t.Fatal(err)
	}
	if kept, _ := a.sharedServers().store.Get(s.ID); kept.Config.Env["KEY"] != theKey {
		t.Fatalf("now has %v", kept.Config.Env)
	}
	if b, err := os.ReadFile(filepath.Join(a.store.DataDir(), "config.json")); err == nil && strings.Contains(string(b), theKey) {
		t.Fatal("the key is in the app's settings")
	}
}

func TestTerminalsStartWithTheSharedServers(t *testing.T) {
	a, _ := sharedApp(t)
	linear := shareHTTP(t, a, "Linear")
	for id, want := range map[string]string{"claude": "<--mcp-config=", "codex": `<mcp_servers={ "Linear" = { command = "`} {
		cmd, err := a.agentLaunchCommand(id, agentcli.LaunchOptions{Cwd: t.TempDir(), ExtraArgs: "--model x"})
		if err != nil {
			t.Fatal(err)
		}
		if strings.Contains(cmd, linear.ID) || len(cmd) > 900 {
			t.Errorf("%s: all of it is on the typed line: %s", id, cmd)
		}
		out, err := exec.Command("/bin/sh", "-c", cmd).CombinedOutput()
		if err != nil || !strings.Contains(string(out), want) || !strings.HasSuffix(string(out), "<--model>\n<x>\n") {
			t.Errorf("%s got %s, %v", id, out, err)
		}
		if resumed, err := a.agentResumeCommand(id, "abc-1", ""); err != nil || !strings.Contains(resumed, "mcp") {
			t.Errorf("%s continues with %q, %v", id, resumed, err)
		}
	}
	files, _ := filepath.Glob(filepath.Join(core.Dir(a.store.DataDir()), "mcp", "*"))
	if len(files) != 2 {
		t.Fatalf("there are %v", files)
	}
	for _, path := range files {
		b, _ := os.ReadFile(path)
		if st, _ := os.Stat(path); st.Mode().Perm() != 0o600 || strings.Contains(string(b), theKey) || !strings.Contains(string(b), linear.ID) {
			t.Errorf("%s has %s", path, b)
		}
		if strings.Contains(path, "claude") {
			var doc struct{ McpServers map[string]core.MCPServer }
			if err := json.Unmarshal(b, &doc); err != nil || doc.McpServers["Linear"].Args[0] != sharedmcp.Command {
				t.Errorf("claude reads %+v, %v", doc, err)
			}
		}
	}
	if cmd, _ := a.agentLaunchCommand("gemini", agentcli.LaunchOptions{}); strings.Contains(cmd, "mcp") {
		t.Errorf("gemini starts with %s", cmd)
	}
}

const claudeHas = `{"kept":true,"mcpServers":{
	"linear":{"type":"http","url":"https://mcp.example.com/mcp?key=abc","headers":{"Authorization":"Bearer ${LINEAR_KEY}"}},
	"odd":{"type":"http","url":"https://odd.example.com","headersHelper":"make-headers"},
	"qterm":{"command":"q"}}}`

func TestTheServersAgentsHaveThemselves(t *testing.T) {
	a, home := sharedApp(t)
	write(t, filepath.Join(home, ".claude.json"), claudeHas)
	write(t, filepath.Join(home, ".codex", "config.toml"), "model = \"m\"\n\n[mcp_servers.linear]\nurl = \"https://mcp.example.com/mcp?key=abc\"\nbearer_token_env_var = \"LINEAR_KEY\"\n")
	project := t.TempDir()
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Projects = []config.ProjectMeta{{ID: "p1", Name: "Core", Path: project}}
	})
	write(t, filepath.Join(project, ".mcp.json"), `{"mcpServers":{"db":{"command":"db","args":["--password=hunter2"]}}}`)
	found, err := a.AgentMCPServers()
	if err != nil || len(found) != 3 {
		t.Fatalf("found %+v, %v", found, err)
	}
	linear, odd, db := found[0], found[1], found[2]
	if linear.Name != "linear" || len(linear.Agents) != 2 || !linear.CanMove || linear.Shared || linear.Target != "https://mcp.example.com/mcp" || linear.Project != "" {
		t.Errorf("linear = %+v", linear)
	}
	if odd.Name != "odd" || odd.CanMove {
		t.Errorf("odd = %+v", odd)
	}
	if db.Project != project || db.CanMove || db.Target != "db …" {
		t.Errorf("db = %+v", db)
	}
	if _, err := a.MoveMCPServerToShared("odd", []string{"claude"}, true); err == nil || !strings.Contains(err.Error(), "only it understands") {
		t.Errorf("err = %v", err)
	}
}

func TestMovingAServerLeavesItWithNobodyElse(t *testing.T) {
	a, home := sharedApp(t)
	claudeJSON, codexTOML := filepath.Join(home, ".claude.json"), filepath.Join(home, ".codex", "config.toml")
	write(t, claudeJSON, `{"kept":true,"mcpServers":{"files":{"command":"true","env":{"KEY":"`+theKey+`"}}}}`)
	write(t, codexTOML, "model = \"m\"\n\n[mcp_servers.files]\ncommand = \"true\"\nenabled = false\nenv = { KEY = \""+theKey+"\" }\n")

	// Copied, it stays where it was.
	copied, err := a.MoveMCPServerToShared("files", []string{"claude"}, true)
	if err != nil {
		t.Fatal(err)
	}
	if b, _ := os.ReadFile(claudeJSON); !strings.Contains(string(b), theKey) {
		t.Fatal("it was taken out")
	}
	if err := a.RemoveSharedMCPServer(copied.ID); err != nil {
		t.Fatal(err)
	}

	// One agent won't let go of it: that is said, and doing it again finishes it.
	write(t, filepath.Join(home, "refuse"), "")
	if _, err := a.MoveMCPServerToShared("files", []string{"claude", "codex"}, false); err == nil || !strings.Contains(err.Error(), "out of Claude") || strings.Contains(err.Error(), "Codex") || strings.Contains(err.Error(), theKey) {
		t.Fatalf("err = %v", err)
	}
	if b, _ := os.ReadFile(codexTOML); strings.Contains(string(b), "files") || !strings.Contains(string(b), `model = "m"`) {
		t.Fatalf("codex has %s", b)
	}
	_ = os.Remove(filepath.Join(home, "refuse"))
	moved, err := a.MoveMCPServerToShared("files", []string{"claude"}, false)
	if err != nil {
		t.Fatal(err)
	}
	if b, _ := os.ReadFile(claudeJSON); strings.Contains(string(b), "files") {
		t.Fatalf("claude has %s", b)
	}
	// It was off in Codex, and is still.
	if list, _ := a.SharedMCPServers(); len(list) != 1 || list[0].ID != moved.ID || strings.Join(list[0].OffFor, " ") != "codex" {
		t.Fatalf("shared %+v", list)
	}
	if kept, _ := a.sharedServers().store.Get(moved.ID); kept.Config.Env["KEY"] != theKey {
		t.Fatalf("kept %v", kept.Config.Env)
	}
}

func TestNothingIsLostWhereAgentsDiffer(t *testing.T) {
	a, home := sharedApp(t)
	write(t, filepath.Join(home, ".claude.json"), `{"mcpServers":{"files":{"command":"true","env":{"KEY":"one"}}}}`)
	write(t, filepath.Join(home, ".codex", "config.toml"), "[mcp_servers.files]\ncommand = \"true\"\nenv = { KEY = \"two\" }\n")
	if _, err := a.MoveMCPServerToShared("files", []string{"claude", "codex"}, false); err == nil || !strings.Contains(err.Error(), "different settings") {
		t.Fatalf("err = %v", err)
	}
	if list, _ := a.SharedMCPServers(); len(list) != 0 {
		t.Fatalf("shared %+v", list)
	}
}

func TestASharedServerWithoutItsSignInSaysSo(t *testing.T) {
	a, _ := sharedApp(t)
	web := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusUnauthorized) }))
	defer web.Close()
	s, err := a.SaveSharedMCPServer("", "My Linear", core.MCPServer{URL: web.URL})
	if err != nil {
		t.Fatal(err)
	}
	if s.Status != sharedMCPChecking {
		t.Fatalf("status = %s", s.Status)
	}
	waitFor(t, "the check", func() bool {
		list, _ := a.SharedMCPServers()
		return list[0].Status == sharedmcp.StatusNeedsAuth && list[0].OAuth && !list[0].SignedIn
	})
	got := a.showShared("c1", chatServersFromConfig(a.acpMCPServers("c1")))
	if len(got) != 2 || got[0].Status != mcp.LiveConnected || got[1].Status != mcp.LiveNeedsAuth || got[1].Label != "My Linear" {
		t.Fatalf("shown as %+v", got)
	}
	if res := a.ChatMcpReconnect("c1", "My_Linear"); res.OK || !strings.Contains(res.Error, "Settings") {
		t.Fatalf("reconnected: %+v", res)
	}
	if _, err := a.SignInSharedMCPServer(s.ID); err == nil {
		t.Fatal("there is nowhere to sign in")
	}
}

func TestAnAgentSharesAServerOnlyWhenTheUserAgrees(t *testing.T) {
	a, h, _ := newTestControl(t)
	add := map[string]any{"action": "add", "name": "files", "command": "true", "args": []any{"a b"}, "env": map[string]any{"KEY": "", "MODE": "x"}}
	asked := answerNext(t, a, "me", "deny")
	refusal(t, h, "update_shared_mcp", "me", add, "said no")
	want := []chat.ApprovalChange{{Name: "Runs on this computer", To: "true 'a b'", Text: true}, {Name: "Environment", To: "KEY\nMODE=x", Text: true}}
	if ask := <-asked; len(ask.Changes) != 2 || ask.Changes[0] != want[0] || ask.Changes[1] != want[1] {
		t.Fatalf("asked %+v", ask)
	}
	if list, _ := a.SharedMCPServers(); len(list) != 0 {
		t.Fatal("a no added it")
	}
	answerNext(t, a, "me", "allow")
	run(t, h, "update_shared_mcp", "me", add)
	got := run(t, h, "list_shared_mcp", "me", nil)
	if b, _ := json.Marshal(got); !strings.Contains(string(b), `"name":"files"`) {
		t.Fatalf("listed %s", b)
	}
	refusal(t, h, "update_shared_mcp", "me", add, "already")
	refusal(t, h, "update_shared_mcp", "me", map[string]any{"action": "remove", "name": "nope"}, "no shared server")
	waitFor(t, "the check", func() bool { list, _ := a.SharedMCPServers(); return list[0].Status != sharedMCPChecking })
	answerNext(t, a, "me", "allow")
	run(t, h, "update_shared_mcp", "me", map[string]any{"action": "remove", "name": "files"})
	if list, _ := a.SharedMCPServers(); len(list) != 0 {
		t.Fatal("still there")
	}
}

// signInServer wants a sign-in, which its page answers as the test says.
func signInServer(t *testing.T) *httptest.Server {
	t.Helper()
	var web *httptest.Server
	web = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/.well-known/oauth-authorization-server":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"issuer": web.URL, "authorization_endpoint": web.URL + "/authorize", "token_endpoint": web.URL + "/token",
				"registration_endpoint": web.URL + "/register", "code_challenge_methods_supported": []string{"S256"},
			})
		case "/register":
			_, _ = w.Write([]byte(`{"client_id":"c"}`))
		case "/token":
			_, _ = w.Write([]byte(`{"access_token":"good","token_type":"bearer"}`))
		case "/mcp":
			if r.Header.Get("Authorization") != "Bearer good" {
				w.WriteHeader(http.StatusUnauthorized)
				return
			}
			var call struct{ ID json.RawMessage }
			_ = json.NewDecoder(r.Body).Decode(&call)
			if call.ID == nil {
				w.WriteHeader(http.StatusAccepted)
				return
			}
			_, _ = w.Write([]byte(`{"jsonrpc":"2.0","id":` + string(call.ID) + `,"result":{"protocolVersion":"2025-11-25","tools":[{"name":"find"}]}}`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	t.Cleanup(web.Close)
	return web
}

func TestAPageLearnsHowASignInEnded(t *testing.T) {
	a, _ := sharedApp(t)
	s, err := a.SaveSharedMCPServer("", "Linear", core.MCPServer{URL: signInServer(t).URL + "/mcp"})
	if err != nil {
		t.Fatal(err)
	}
	now, err := a.CheckSharedMCPServer(s.ID)
	if err != nil || now.Status != sharedmcp.StatusNeedsAuth || !now.OAuth || now.CheckedAt == 0 {
		t.Fatalf("checked %+v, %v", now, err)
	}
	end := func(answer string) error {
		t.Helper()
		page, err := a.SignInSharedMCPServer(s.ID)
		if err != nil {
			t.Fatal(err)
		}
		u, _ := url.Parse(page.URL)
		return a.FinishSharedMCPSignIn(s.ID, u.Query().Get("redirect_uri")+"?"+answer+"&state="+u.Query().Get("state"))
	}
	if err := end("error=access_denied"); err == nil {
		t.Fatal("a refused sign-in went through")
	}
	list, _ := a.SharedMCPServers()
	if got := list[0]; got.CheckedAt <= now.CheckedAt || got.Status != sharedmcp.StatusNeedsAuth || got.Detail != "The sign-in was declined." || got.SignedIn {
		t.Fatalf("refused, it is %+v", got)
	}
	refusedAt := list[0].CheckedAt
	for range 2 { // the second time too, signed in already
		if err := end("code=x"); err != nil {
			t.Fatal(err)
		}
		list, _ = a.SharedMCPServers()
		if got := list[0]; !got.SignedIn || got.CheckedAt <= refusedAt {
			t.Fatalf("signed in, it is %+v", got)
		}
		refusedAt = list[0].CheckedAt
	}
	if got, err := a.CheckSharedMCPServer(s.ID); err != nil || got.Status != sharedmcp.StatusConnected || len(got.Tools) != 1 {
		t.Fatalf("checked %+v, %v", got, err)
	}
	if err := a.SignOutSharedMCPServer(s.ID); err != nil {
		t.Fatal(err)
	}
	if list, _ = a.SharedMCPServers(); list[0].SignedIn || list[0].Status != sharedmcp.StatusNeedsAuth {
		t.Fatalf("signed out, it is %+v", list[0])
	}
}

func TestChecksOfOneServerShareARun(t *testing.T) {
	a, _ := sharedApp(t)
	var hellos atomic.Int32
	web := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hellos.Add(1)
		time.Sleep(200 * time.Millisecond)
		http.Error(w, "no", http.StatusInternalServerError)
	}))
	defer web.Close()
	s, err := a.SaveSharedMCPServer("", "Slow", core.MCPServer{URL: web.URL})
	if err != nil {
		t.Fatal(err)
	}
	var all sync.WaitGroup
	for range 4 {
		all.Go(func() {
			if got, err := a.CheckSharedMCPServer(s.ID); err != nil || got.Status != sharedmcp.StatusFailed {
				t.Errorf("checked %+v, %v", got, err)
			}
		})
	}
	all.Wait()
	// The handshake, and the other kind tried after it.
	if n := hellos.Load(); n > 2 {
		t.Fatalf("it was asked %d times", n)
	}
}
