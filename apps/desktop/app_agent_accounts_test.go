package main

import (
	"encoding/base64"
	"os"
	"path/filepath"
	"testing"

	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
	"qterm/internal/config"
	ptymgr "qterm/internal/pty"
	"qterm/internal/sessionlaunch"
)

// accountsApp has Codex with its own login and one more account, "work".
func accountsApp(t *testing.T, sessions ...config.SessionMeta) (*App, *fakeProvider) {
	t.Helper()
	a, prov := newChatTestApp(t, sessions...)
	a.chatProviderFor = func(id string) (core.ChatProvider, bool) { return prov, id == "codex" }
	trackActivity(a)
	a.pty = ptymgr.NewManager("/bin/sh", func(string, []byte) {}, func(string, int) {})
	t.Cleanup(a.pty.CloseAll)
	home, _ := os.UserHomeDir()
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.AgentAccounts = []config.AgentAccount{{ID: "work", AdapterID: "codex", Name: "Work"}}
	})
	signIn(t, filepath.Join(home, ".codex"), "me@home")
	signIn(t, a.accountDir("codex", "work"), "me@work")
	return a, prov
}

func signIn(t *testing.T, dir, email string) {
	t.Helper()
	claims := base64.RawURLEncoding.EncodeToString([]byte(`{"email":"` + email + `","https://api.openai.com/auth":{"chatgpt_plan_type":"plus"}}`))
	if err := os.MkdirAll(dir, 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "auth.json"), []byte(`{"tokens":{"access_token":"t","id_token":"h.`+claims+`.s"}}`), 0o600); err != nil {
		t.Fatal(err)
	}
}

func codexChat(id, account string) config.SessionMeta {
	s := chatSession(id)
	s.AdapterID, s.AccountID, s.AgentSessionID = "codex", account, "rec-"+id
	return s
}

func (p *fakeProvider) homeOf(id string) string {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.opts[id].Env.Set["CODEX_HOME"]
}

func TestEachAccountIsShownWithWhoIsSignedIn(t *testing.T) {
	a, _ := accountsApp(t, codexChat("c1", "work"), codexChat("c2", ""), codexChat("c3", "gone"))
	rows, err := a.AgentAccounts("codex", true)
	if err != nil || len(rows) != 2 {
		t.Fatalf("%+v %v", rows, err)
	}
	own, work := rows[0], rows[1]
	if own.ID != config.OwnAccount || own.Email != "me@home" || !own.Active || own.Sessions != 2 || own.Plan != "plus" {
		t.Errorf("own login: %+v", own)
	}
	if work.ID != "work" || work.Name != "Work" || work.Email != "me@work" || work.Active || work.Sessions != 1 || !work.SignedIn {
		t.Errorf("work: %+v", work)
	}
	if rows, _ := a.AgentAccounts("gemini", false); len(rows) != 0 {
		t.Errorf("an agent with one login has no accounts to list: %+v", rows)
	}
}

func TestNewSessionsRunOnTheAccountInUse(t *testing.T) {
	a, prov := accountsApp(t)
	start := func(spec sessionlaunch.Spec) SessionDTO {
		t.Helper()
		spec.AdapterID, spec.View = "codex", sessionlaunch.ViewChat
		dto, err := a.createAgentSession(spec)
		if err != nil {
			t.Fatal(err)
		}
		waitFor(t, "the agent to start", func() bool { return prov.conn(dto.ID) != nil })
		return dto
	}
	first := start(sessionlaunch.Spec{})
	if first.AccountID != "" || prov.homeOf(first.ID) != "" {
		t.Errorf("before any is picked: %+v on %q", first, prov.homeOf(first.ID))
	}
	if err := a.AgentAccountUse("codex", "work"); err != nil {
		t.Fatal(err)
	}
	dir := a.accountDir("codex", "work")
	second := start(sessionlaunch.Spec{})
	if second.AccountID != "work" || prov.homeOf(second.ID) != dir {
		t.Errorf("after: %+v on %q", second, prov.homeOf(second.ID))
	}
	if sess, _ := a.pty.Get(second.ID); sess.Getenv("CODEX_HOME") != dir {
		t.Error("its terminal isn't on the account")
	}
	if got := start(sessionlaunch.Spec{AccountID: config.OwnAccount}); got.AccountID != "" {
		t.Errorf("asked for the own login: %+v", got)
	}
	// What a session starts stays with its account.
	if got := start(sessionlaunch.Spec{ParentID: first.ID}); got.AccountID != "" {
		t.Errorf("a helper: %+v", got)
	}
	if got := a.accountOf(config.SessionMeta{AdapterID: "claude", AccountID: "work"}); got != "" {
		t.Errorf("another agent's account: %q", got)
	}
}

func TestASessionMovesToAnotherAccountWithItsConversation(t *testing.T) {
	a, prov := accountsApp(t, codexChat("c1", ""))
	if err := a.submitPrompt("c1", "hello"); err != nil {
		t.Fatal(err)
	}
	if err := a.SessionUseAccount("c1", "work", false); err == nil {
		t.Fatal("moved in the middle of a turn")
	}
	a.chat.SetWorking("c1", false)
	old := prov.conn("c1")
	if err := a.SessionUseAccount("c1", "work", false); err != nil {
		t.Fatal(err)
	}
	waitFor(t, "the agent on the other account", func() bool { return prov.conn("c1") != old && prov.homeOf("c1") != "" })
	meta, _ := a.sessionMeta("c1")
	if meta.AccountID != "work" || meta.AgentSessionID != "rec-c1" || prov.opts["c1"].ResumeID != "rec-c1" {
		t.Errorf("moved: %+v", meta)
	}
}

func TestALimitIsOneAccountsAlone(t *testing.T) {
	a, _ := accountsApp(t, codexChat("c1", "work"))
	a.turnFailed("c1", chat.Failure{Kind: chat.FailureSignIn}, false)
	if p := a.agentProblem("codex"); p != "" {
		t.Errorf("the account in use works: %q", p)
	}
	if err := a.AgentAccountUse("codex", "work"); err != nil {
		t.Fatal(err)
	}
	if a.agentProblem("codex") == "" {
		t.Error("the one that failed is in use now")
	}
}

func TestRemovingAnAccountKeepsItsSessions(t *testing.T) {
	a, _ := accountsApp(t, codexChat("c1", "work"))
	_ = a.AgentAccountUse("codex", "work")
	if _, err := a.readyAccount("codex", "work"); err != nil {
		t.Fatal(err)
	}
	home, _ := os.UserHomeDir()
	said := filepath.Join(home, ".codex", "sessions", "1.jsonl")
	if err := os.WriteFile(filepath.Join(a.accountDir("codex", "work"), "sessions", "1.jsonl"), []byte("hi"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := a.AgentAccountRemove("codex", "work"); err != nil {
		t.Fatal(err)
	}
	cfg := a.store.Get()
	meta, _ := a.sessionMeta("c1")
	if len(cfg.AgentAccounts) != 0 || cfg.AccountInUse("codex") != "" || meta.AccountID != "" || meta.AgentSessionID != "rec-c1" {
		t.Errorf("left: %+v %+v", cfg.AgentAccounts, meta)
	}
	if _, err := os.Stat(a.accountDir("codex", "work")); err == nil {
		t.Error("the login is still on disk")
	}
	if _, err := os.Stat(said); err != nil {
		t.Error("what was said went with the account")
	}
	if _, err := os.Stat(filepath.Join(home, ".codex", "auth.json")); err != nil {
		t.Error("the agent's own login went too")
	}
}

func TestAnAccountThatCantReadTheConversationStartsOver(t *testing.T) {
	a, prov := accountsApp(t, codexChat("c1", "work"))
	a.chatCatalog = chat.NewCatalog("")
	if err := a.submitPrompt("c1", "Rename the loader"); err != nil {
		t.Fatal(err)
	}
	old := prov.conn("c1")
	a.chat.UpsertItem("c1", chat.Item{Kind: "notice", ID: "err", Tone: "error", Text: `{"code":"invalid_encrypted_content"}`})
	a.chat.SetWorking("c1", false)
	waitFor(t, "a conversation of its own", func() bool {
		now := prov.conn("c1")
		return now != old && len(now.messages()) > 0
	})
	meta, _ := a.sessionMeta("c1")
	if meta.AccountID != "work" || meta.AgentSessionID == "rec-c1" || len(meta.EarlierConversations) != 1 {
		t.Errorf("started over as %+v", meta)
	}
}

func TestSwitchingAgentsAndBackKeepsTheSessionsAccount(t *testing.T) {
	a, prov := accountsApp(t, codexChat("c1", "work"))
	other := &fakeProvider{conns: map[string]*fakeConn{}, opts: map[string]core.ChatStartOptions{}}
	a.chatProviderFor = func(id string) (core.ChatProvider, bool) {
		switch id {
		case "codex":
			return prov, true
		case "fake2":
			return other, true
		}
		return nil, false
	}
	a.chatCatalog = chat.NewCatalog("")
	// New codex sessions now go to the CLI's own login, not "work".
	if err := a.AgentAccountUse("codex", config.OwnAccount); err != nil {
		t.Fatal(err)
	}
	if err := a.submitPrompt("c1", "Start on work account"); err != nil {
		t.Fatal(err)
	}
	a.chat.AppendAssistant("c1", "a1", "Done.")
	a.chat.SetWorking("c1", false)

	// Switch codex ("work") -> fake2, then send a message so the hand-off runs.
	if _, err := a.ChatSwitchAdapter("c1", "fake2", "", ""); err != nil {
		t.Fatal(err)
	}
	if _, err := a.ChatSend("c1", "Continue on fake2", nil); err != nil {
		t.Fatal(err)
	}
	a.updateSessionMeta("c1", func(s *config.SessionMeta) { s.AgentSessionID = "rec-f2" })
	a.chat.SetWorking("c1", false)

	// Switch back fake2 -> codex: must restore "work", not AccountInUse ("").
	if _, err := a.ChatSwitchAdapter("c1", "codex", "", ""); err != nil {
		t.Fatal(err)
	}
	if _, err := a.ChatSend("c1", "Back to codex", nil); err != nil {
		t.Fatal(err)
	}
	meta, _ := a.sessionMeta("c1")
	if meta.AccountID != "work" {
		t.Fatalf("after switching back, AccountID = %q, want %q (earlier=%+v)", meta.AccountID, "work", meta.EarlierConversations)
	}
}
