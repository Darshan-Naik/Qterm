package main

import (
	"cmp"
	"context"
	"fmt"
	"maps"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"

	"qterm/internal/agentcli"
	"qterm/internal/agentcli/core"
	"qterm/internal/ansitext"
	"qterm/internal/chat"
	"qterm/internal/config"
	ptymgr "qterm/internal/pty"
	"qterm/internal/sessionlaunch"
	"qterm/internal/shellenv"
)

// An agent signed in to several accounts at once. Its CLI's own login is the
// first; each further one is a folder the CLI is pointed at, which shares the
// user's setup and conversations with the first (core.AccountHome). Every session
// keeps to the account it was given, and the one in use is what new ones get.
//
// The app never moves a session to another account by itself, a used up plan
// included: that is the user's to do, one session at a time.

const (
	eventAgentAccountsChanged = "agent-accounts:changed"
	accountsFolder            = "accounts"

	// loginKept is how long who is signed in is believed: asking starts the CLI.
	loginKept   = time.Minute
	loginWithin = 20 * time.Second
)

// AgentAccount is one of the accounts an agent can work on.
type AgentAccount struct {
	// ID is "own" for the CLI's own login.
	ID        string `json:"id"`
	AdapterID string `json:"adapterId"`
	Name      string `json:"name,omitempty"`
	SignedIn  bool   `json:"signedIn"`
	Email     string `json:"email,omitempty"`
	Org       string `json:"org,omitempty"`
	Plan      string `json:"plan,omitempty"`
	// Active: new sessions run on it.
	Active bool `json:"active"`
	// Sessions is how many open ones run on it.
	Sessions int `json:"sessions"`
	// Problem: the CLI couldn't be asked who is signed in.
	Problem string `json:"problem,omitempty"`
}

// AgentAccountSignIn is a sign-in under way: the account, and the terminal it
// runs in.
type AgentAccountSignIn struct {
	AccountID string `json:"accountId"`
	SessionID string `json:"sessionId"`
}

// accountBook is what is known of the accounts beyond the config.
type accountBook struct {
	mu     sync.Mutex
	logins map[string]knownLogin // by adapter@account
	// preparing keeps two sessions starting at once from setting up the same
	// folder.
	preparing sync.Mutex
}

type knownLogin struct {
	login core.AccountLogin
	err   error
	at    time.Time
}

// ── Which account ───────────────────────────────────────────────────────────

// accountOf is the account a session runs on; "" is the CLI's own login, which
// one whose account is gone falls back to.
func (a *App) accountOf(meta config.SessionMeta) string {
	if acc, ok := a.store.Get().Account(sessionAdapterID(meta.AdapterID, meta.AgentCLI), meta.AccountID); ok {
		return acc.ID
	}
	return ""
}

// accountFor is the account a new session gets: the one asked for, that of the
// session it helps, or the one in use.
func (a *App) accountFor(spec sessionlaunch.Spec, adapterID string) string {
	cfg := a.store.Get()
	if spec.AccountID == config.OwnAccount {
		return ""
	}
	if acc, ok := cfg.Account(adapterID, spec.AccountID); ok {
		return acc.ID
	}
	from := spec.ParentID
	if from == "" && spec.Delegated != nil {
		from = spec.Delegated.By
	}
	if parent, ok := a.sessionMeta(from); from != "" && ok && sessionAdapterID(parent.AdapterID, parent.AgentCLI) == adapterID {
		return a.accountOf(parent)
	}
	return cfg.AccountInUse(adapterID)
}

func (a *App) accountDir(adapterID, accountID string) string {
	return filepath.Join(a.store.DataDir(), accountsFolder, adapterID, accountID)
}

// accountEnv has an agent's CLI run on an account; nothing for its own login.
func (a *App) accountEnv(adapterID, accountID string) core.EnvChange {
	if accountID == "" {
		return core.EnvChange{}
	}
	ad, _ := agentcli.Find(adapterID)
	home, ok := core.AccountsOf(ad)
	if !ok {
		return core.EnvChange{}
	}
	return home.Env(a.accountDir(adapterID, accountID))
}

// readyAccount is accountEnv with the account's folder brought up to date: what
// to start the CLI with.
func (a *App) readyAccount(adapterID, accountID string) (core.EnvChange, error) {
	if accountID == "" {
		return core.EnvChange{}, nil
	}
	ad, _ := agentcli.Find(adapterID)
	home, ok := core.AccountsOf(ad)
	if !ok {
		return core.EnvChange{}, nil
	}
	dir := a.accountDir(adapterID, accountID)
	a.agentLogins.preparing.Lock()
	err := home.Prepare(dir)
	a.agentLogins.preparing.Unlock()
	if err != nil {
		return core.EnvChange{}, fmt.Errorf("Couldn't set up the account's folder. %s", err)
	}
	return home.Env(dir), nil
}

// accountInUseEnv has an agent's CLI run on the account its new work goes to.
func (a *App) accountInUseEnv(adapterID string) core.EnvChange {
	env, _ := a.readyAccount(adapterID, a.store.Get().AccountInUse(adapterID))
	return env
}

// terminalEnv is what a session's terminal is given, so that an agent the user
// starts there by hand is on the session's account too.
func (a *App) terminalEnv(meta config.SessionMeta) map[string]string {
	return a.accountEnv(sessionAdapterID(meta.AdapterID, meta.AgentCLI), a.accountOf(meta)).Set
}

// onItsAccount has a command typed into a session's terminal run on the
// session's account. Most often that is the terminal's already, and nothing is
// added.
func (a *App) onItsAccount(sess *ptymgr.Session, adapterID, command string) string {
	meta, ok := a.sessionMeta(sess.ID)
	if !ok {
		return command
	}
	account := a.accountOf(meta)
	env, err := a.readyAccount(adapterID, account)
	if err != nil {
		println("agent account:", err.Error())
		env = a.accountEnv(adapterID, account)
	}
	// It may have been started on another account.
	for _, key := range sess.GivenEnv() {
		if _, set := env.Set[key]; !set {
			env.Unset = append(slices.Clone(env.Unset), key)
		}
	}
	if env.Empty() {
		return command
	}
	shell := agentcli.ShellEnv()
	return env.Typed(command, func(key string) string {
		return cmp.Or(sess.Getenv(key), shell(key))
	})
}

// ── Who is signed in ────────────────────────────────────────────────────────

// AgentAccounts lists an agent's accounts, its own login first. None for an
// agent that can only be signed in once. fresh asks again who is signed in.
func (a *App) AgentAccounts(adapterID string, fresh bool) ([]AgentAccount, error) {
	adapterID = strings.TrimSpace(adapterID)
	ad, ok := agentcli.Find(adapterID)
	if _, keeps := core.AccountsOf(ad); !ok || !keeps {
		return []AgentAccount{}, nil
	}
	cfg := a.store.Get()
	inUse := cfg.AccountInUse(adapterID)
	open := map[string]int{}
	for _, s := range cfg.Sessions {
		if !s.Archived && s.Kind == sessionlaunch.KindAgent && sessionAdapterID(s.AdapterID, s.AgentCLI) == adapterID {
			open[a.accountOf(s)]++
		}
	}
	rows := append([]config.AgentAccount{{AdapterID: adapterID}}, cfg.AccountsOf(adapterID)...)
	out := make([]AgentAccount, len(rows))
	var wg sync.WaitGroup
	for i, row := range rows {
		wg.Add(1)
		go func() {
			defer wg.Done()
			login, err := a.accountLogin(adapterID, row.ID, fresh)
			out[i] = AgentAccount{
				ID: cmp.Or(row.ID, config.OwnAccount), AdapterID: adapterID, Name: row.Name,
				SignedIn: login.SignedIn, Email: login.Email, Org: login.Org, Plan: login.Plan,
				Active: row.ID == inUse, Sessions: open[row.ID],
			}
			if err != nil {
				out[i].Problem = "Couldn’t check who is signed in."
			}
		}()
	}
	wg.Wait()
	return out, nil
}

func (a *App) accountLogin(adapterID, accountID string, fresh bool) (core.AccountLogin, error) {
	key := adapterID + "@" + accountID
	book := &a.agentLogins
	book.mu.Lock()
	known, ok := book.logins[key]
	book.mu.Unlock()
	if ok && !fresh && time.Since(known.at) < loginKept {
		return known.login, known.err
	}
	ad, _ := agentcli.Find(adapterID)
	home, keeps := core.AccountsOf(ad)
	if !keeps {
		return core.AccountLogin{}, nil
	}
	dir := ""
	if accountID != "" {
		dir = a.accountDir(adapterID, accountID)
	}
	ctx, cancel := context.WithTimeout(context.Background(), loginWithin)
	defer cancel()
	login, err := home.Login(ctx, dir)
	book.mu.Lock()
	defer book.mu.Unlock()
	if book.logins == nil {
		book.logins = map[string]knownLogin{}
	}
	book.logins[key] = knownLogin{login: login, err: err, at: time.Now()}
	return login, err
}

// accountLabel is what to call an account: the user's name for it, else who was
// last seen signed in to it.
func (a *App) accountLabel(adapterID, accountID string) string {
	acc, _ := a.store.Get().Account(adapterID, accountID)
	a.agentLogins.mu.Lock()
	login := a.agentLogins.logins[adapterID+"@"+accountID].login
	a.agentLogins.mu.Unlock()
	usual := "Account " + accountID
	if accountID == "" {
		usual = "The agent’s own login"
	}
	return cmp.Or(acc.Name, login.Email, usual)
}

// accountSignedOut reports whether the account an agent's new work goes to is
// known to be signed out. Its own login's state comes with its install.
func (a *App) accountSignedOut(adapterID, accountID string) bool {
	login, err := a.accountLogin(adapterID, accountID, false)
	return err == nil && !login.SignedIn
}

// forgetLogins has everyone who asks look again who is signed in.
func (a *App) forgetLogins() {
	a.agentLogins.mu.Lock()
	a.agentLogins.logins = nil
	a.agentLogins.mu.Unlock()
}

func (a *App) accountsChanged() {
	a.forgetLogins()
	a.emit(eventAgentAccountsChanged)
	a.health().SetupChanged()
	a.usageProvidersChanged()
}

// ── Adding, signing in, removing ────────────────────────────────────────────

// accountHome is an agent that can have several accounts, by its id.
func accountHome(adapterID string) (agentcli.Adapter, core.AccountHome, error) {
	ad, ok := agentcli.Find(strings.TrimSpace(adapterID))
	if !ok {
		return nil, core.AccountHome{}, fmt.Errorf("Unknown agent.")
	}
	home, ok := core.AccountsOf(ad)
	if !ok {
		return nil, core.AccountHome{}, fmt.Errorf("%s can be signed in to one account at a time.", ad.Name())
	}
	return ad, home, nil
}

func (a *App) knownAccount(adapterID, accountID string) (string, error) {
	if accountID == config.OwnAccount {
		return "", nil
	}
	if acc, ok := a.store.Get().Account(adapterID, accountID); ok {
		return acc.ID, nil
	}
	return "", fmt.Errorf("That account is gone.")
}

// AgentAccountAdd makes room for one more account of an agent's and signs in to
// it, in a terminal. away is for a user at another computer, whose browser isn't
// on this one.
func (a *App) AgentAccountAdd(adapterID, name string, away bool) (AgentAccountSignIn, error) {
	ad, _, err := accountHome(adapterID)
	if err != nil {
		return AgentAccountSignIn{}, err
	}
	if !agentcli.CLIInstalled(ad.ID()) {
		return AgentAccountSignIn{}, fmt.Errorf("Install %s first.", ad.Name())
	}
	acc := config.AgentAccount{ID: uuid.NewString()[:8], AdapterID: ad.ID(), Name: strings.TrimSpace(name), AddedAt: time.Now()}
	if _, err := a.readyAccount(acc.AdapterID, acc.ID); err != nil {
		return AgentAccountSignIn{}, err
	}
	if err := a.store.Update(func(cfg *config.AppConfig) {
		cfg.AgentAccounts = append(slices.Clone(cfg.AgentAccounts), acc)
	}); err != nil {
		return AgentAccountSignIn{}, err
	}
	a.accountsChanged()
	return a.signInToAccount(ad, acc.ID, away)
}

// AgentAccountSignIn signs in to one of an agent's accounts again, or as someone
// else.
func (a *App) AgentAccountSignIn(adapterID, accountID string, away bool) (AgentAccountSignIn, error) {
	ad, _, err := accountHome(adapterID)
	if err != nil {
		return AgentAccountSignIn{}, err
	}
	accountID, err = a.knownAccount(ad.ID(), accountID)
	if err != nil {
		return AgentAccountSignIn{}, err
	}
	return a.signInToAccount(ad, accountID, away)
}

func (a *App) signInToAccount(ad agentcli.Adapter, accountID string, away bool) (AgentAccountSignIn, error) {
	command := agentcli.SignInCommand(ad)
	if away {
		command = agentcli.SignInAwayCommand(ad)
	}
	if command == "" {
		return AgentAccountSignIn{}, fmt.Errorf("Sign in from the agent’s own terminal.")
	}
	env, err := a.readyAccount(ad.ID(), accountID)
	if err != nil {
		return AgentAccountSignIn{}, err
	}
	was, _ := a.accountLogin(ad.ID(), accountID, true)
	sessionID, err := a.runAgentSetup("Sign in to", ad.ID(), env.Typed(command, agentcli.ShellEnv()), true, func() bool {
		now, err := a.accountLogin(ad.ID(), accountID, true)
		// Signed in as someone already, it is done once that is someone else.
		if err != nil || !now.SignedIn || was.SignedIn && now == was {
			return false
		}
		a.useIfTheOnlyOne(ad.ID(), accountID)
		return true
	})
	if err != nil {
		return AgentAccountSignIn{}, err
	}
	return AgentAccountSignIn{AccountID: cmp.Or(accountID, config.OwnAccount), SessionID: sessionID}, nil
}

// useIfTheOnlyOne puts an account just signed in to in use when the one that is
// can't be worked on.
func (a *App) useIfTheOnlyOne(adapterID, accountID string) {
	inUse := a.store.Get().AccountInUse(adapterID)
	if inUse != accountID && a.accountSignedOut(adapterID, inUse) {
		_ = a.AgentAccountUse(adapterID, cmp.Or(accountID, config.OwnAccount))
	}
}

// AgentAccountUse has an agent's new sessions run on an account. Those open stay
// on theirs.
func (a *App) AgentAccountUse(adapterID, accountID string) error {
	ad, _, err := accountHome(adapterID)
	if err != nil {
		return err
	}
	accountID, err = a.knownAccount(ad.ID(), accountID)
	if err != nil {
		return err
	}
	if err := a.updateSetting(func(cfg *config.AppConfig) {
		active := maps.Clone(cfg.ActiveAccounts)
		if active == nil {
			active = map[string]string{}
		}
		delete(active, ad.ID())
		if accountID != "" {
			active[ad.ID()] = accountID
		}
		cfg.ActiveAccounts = active
	}); err != nil {
		return err
	}
	a.emit(eventAgentAccountsChanged)
	a.usageProvidersChanged()
	return nil
}

// AgentAccountRename names an account; empty goes by who is signed in.
func (a *App) AgentAccountRename(adapterID, accountID, name string) error {
	if _, err := a.knownAccount(adapterID, accountID); err != nil {
		return err
	}
	if accountID == config.OwnAccount {
		return fmt.Errorf("The agent’s own login goes by who is signed in.")
	}
	if err := a.store.Update(func(cfg *config.AppConfig) {
		accounts := slices.Clone(cfg.AgentAccounts)
		for i := range accounts {
			if accounts[i].ID == accountID {
				accounts[i].Name = strings.TrimSpace(name)
			}
		}
		cfg.AgentAccounts = accounts
	}); err != nil {
		return err
	}
	a.emit(eventAgentAccountsChanged)
	return nil
}

// AgentAccountRemove signs out of a further account and forgets it. Its sessions
// go on with the agent's own login; nothing said in them is lost.
func (a *App) AgentAccountRemove(adapterID, accountID string) error {
	ad, home, err := accountHome(adapterID)
	if err != nil {
		return err
	}
	if accountID == config.OwnAccount {
		return fmt.Errorf("That is the agent’s own login. Sign out of it instead.")
	}
	acc, ok := a.store.Get().Account(ad.ID(), accountID)
	if !ok {
		return nil
	}
	var on []string
	for _, s := range a.store.Get().Sessions {
		if a.accountOf(s) != acc.ID || sessionAdapterID(s.AdapterID, s.AgentCLI) != ad.ID() {
			continue
		}
		if !s.Archived && a.atWork(s.ID) {
			return fmt.Errorf("“%s” is still working on that account. Stop it first.", s.Name)
		}
		on = append(on, s.ID)
	}
	dir := a.accountDir(ad.ID(), acc.ID)
	if command := core.AboutOf(ad).SignOutCommand; command != "" {
		// A login that can't be withdrawn goes with the folder all the same.
		if err := signOut(command, home.Env(dir)); err != nil {
			println("agent account sign-out:", ad.ID(), err.Error())
		}
	}
	if err := a.store.Update(func(cfg *config.AppConfig) {
		cfg.AgentAccounts = slices.DeleteFunc(slices.Clone(cfg.AgentAccounts), func(other config.AgentAccount) bool { return other.ID == acc.ID })
		active := maps.Clone(cfg.ActiveAccounts)
		maps.DeleteFunc(active, func(_, id string) bool { return id == acc.ID })
		cfg.ActiveAccounts = active
	}); err != nil {
		return err
	}
	for _, id := range on {
		a.moveToAccount(id, "")
	}
	// What is shared is only linked there, and stays.
	if err := os.RemoveAll(dir); err != nil {
		println("agent account folder:", err.Error())
	}
	a.accountsChanged()
	if a.running() {
		a.emit("sessions:changed")
	}
	return nil
}

// signOut runs an agent's sign-out command.
func signOut(command string, env core.EnvChange) error {
	ctx, cancel := context.WithTimeout(context.Background(), signOutWithin)
	defer cancel()
	cmd := exec.CommandContext(ctx, "/bin/sh", "-c", command)
	home := core.UserHomeDir()
	cmd.Dir, cmd.Env = home, env.Apply(shellenv.Env(home))
	out, err := cmd.CombinedOutput()
	if err != nil {
		lines := strings.Split(strings.TrimSpace(ansitext.Plain(out)), "\n")
		return fmt.Errorf("%s", cmp.Or(lines[len(lines)-1], err.Error()))
	}
	return nil
}

// ── Moving a session ────────────────────────────────────────────────────────

// atWork reports whether a session's agent is in the middle of something.
func (a *App) atWork(sessionID string) bool {
	if a.chat != nil && a.isChatView(sessionID) {
		turn, _ := a.chat.Activity(sessionID)
		return turn.Working || turn.Approvals > 0 || a.chat.IsUnsettled(sessionID)
	}
	return a.activity != nil && a.activity.Unfinished(sessionID)
}

// SessionUseAccount moves a session to another of its agent's accounts: the same
// conversation, from the next message on. carryOn picks up at once a turn that a
// usage limit had stopped.
func (a *App) SessionUseAccount(sessionID, accountID string, carryOn bool) error {
	meta, ok := a.sessionMeta(strings.TrimSpace(sessionID))
	if !ok {
		return fmt.Errorf("session not found")
	}
	if err := a.guardUserLifecycle(meta.ID); err != nil {
		return err
	}
	adapterID := sessionAdapterID(meta.AdapterID, meta.AgentCLI)
	if _, _, err := accountHome(adapterID); err != nil {
		return err
	}
	to, err := a.knownAccount(adapterID, accountID)
	if err != nil {
		return err
	}
	if to != a.accountOf(meta) {
		// Moving ends the agent's process, and its turn with it.
		if a.atWork(meta.ID) {
			return fmt.Errorf("Stop the agent to switch accounts.")
		}
		if a.accountSignedOut(adapterID, to) {
			return fmt.Errorf("Sign in to that account first.")
		}
		a.moveToAccount(meta.ID, to)
		if a.running() {
			a.emit("sessions:changed")
			a.emit(eventAgentAccountsChanged)
		}
	}
	if carryOn && a.chat != nil && a.isChatView(meta.ID) {
		return shownInChat(a.resumeAfterLimit(meta.ID))
	}
	return nil
}

func (a *App) setSessionAccount(sessionID, accountID string) {
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Sessions {
			if cfg.Sessions[i].ID == sessionID {
				cfg.Sessions[i].AccountID = accountID
				return
			}
		}
	})
}

// moveToAccount has a session's agent start again on an account, its
// conversation kept.
func (a *App) moveToAccount(sessionID, accountID string) {
	a.setSessionAccount(sessionID, accountID)
	meta, ok := a.sessionMeta(sessionID)
	if !ok || meta.Archived {
		return
	}
	if a.chat != nil && a.isChatView(sessionID) {
		a.chat.RemoveItem(sessionID, signInNoticeID)
		a.closeACP(sessionID)
		a.warmChat(sessionID)
		return
	}
	// The agent is the terminal's: a new one, which resumes it.
	if err := a.RestartSession(sessionID); err != nil {
		println("agent account:", err.Error())
	}
}

// CreateAgentSessionOn is CreateAgentSessionInDir on one of the agent's accounts
// ("own" for its own login) rather than the one in use.
func (a *App) CreateAgentSessionOn(accountID, projectID, name, adapterID, view, cwd string) (SessionDTO, error) {
	return a.createUserSession(projectID, name, adapterID, view, cwd, accountID)
}

// Some of what an agent remembers can only be read by the account that wrote it:
// Codex has its reasoning sealed by OpenAI.
var notItsToRead = regexp.MustCompile(`(?i)invalid_encrypted_content|encrypted content.*could not be (verified|decrypted)`)

// startsOver has a chat whose account can't read the conversation it was moved
// with begin a new one on a hand-off, and answer the message that failed. It
// reports whether it did.
func (a *App) startsOver(meta config.SessionMeta, f chat.Failure) bool {
	if f.Kind != chat.FailureOther || !notItsToRead.MatchString(f.Text) || meta.AgentSessionID == "" {
		return false
	}
	if _, err := a.moveChatToAgent(meta.ID, agentMove{
		adapterID: sessionAdapterID(meta.AdapterID, meta.AgentCLI), model: a.chat.Model(meta.ID),
	}); err != nil {
		println("agent account hand-off:", err.Error())
		return false
	}
	return a.chat.Retry(meta.ID) == nil
}
