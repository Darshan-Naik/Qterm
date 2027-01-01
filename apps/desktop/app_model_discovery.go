package main

import (
	"errors"
	"os"
	"strings"
	"sync"
	"time"

	"qterm/internal/agentcli"
	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
)

// What an agent offers, learnt before it is first chatted with: without it a
// picker has only likely models for it, or none, until a first message is sent.
// A look starts the agent with nothing set up, asks it for its models, and
// closes it. Nothing is said to it, so it costs nothing.

const (
	// Behind the first paint and the terminals.
	modelLookDelay = 4 * time.Second
	modelLookTime  = 25 * time.Second
	// How long one that failed is left alone: not signed in, most often.
	modelLookRest = time.Minute
)

// modelLooks keeps to one look per agent at a time, shared by whoever asks.
type modelLooks struct {
	mu     sync.Mutex
	under  map[string]*modelLook
	failed map[string]time.Time
}

type modelLook struct {
	done   chan struct{}
	models []chat.ModelInfo
}

// ChatDiscoverModels is what an agent offers, asked of the agent where it hasn't
// said yet.
func (a *App) ChatDiscoverModels(adapterID string) []chat.ModelInfo {
	adapterID = strings.TrimSpace(adapterID)
	if a.chatCatalog == nil {
		return []chat.ModelInfo{}
	}
	provider, ok := a.chatProvider(adapterID)
	if !ok || a.shuttingDown || a.chatCatalog.HasRun(adapterID) {
		return a.modelsKnown(adapterID)
	}
	l := &a.modelLooks
	l.mu.Lock()
	if look := l.under[adapterID]; look != nil {
		l.mu.Unlock()
		<-look.done
		return look.models
	}
	if at, ok := l.failed[adapterID]; ok && time.Since(at) < modelLookRest {
		l.mu.Unlock()
		return a.modelsKnown(adapterID)
	}
	if l.under == nil {
		l.under, l.failed = map[string]*modelLook{}, map[string]time.Time{}
	}
	look := &modelLook{done: make(chan struct{})}
	l.under[adapterID] = look
	l.mu.Unlock()

	a.waitForAgent(adapterID, func() {})
	list, err := lookForModels(provider, a.accountInUseEnv(adapterID))
	if len(list) > 0 {
		a.keepModels(adapterID, list)
	}
	look.models = a.modelsKnown(adapterID)
	l.mu.Lock()
	delete(l.under, adapterID)
	delete(l.failed, adapterID)
	if err != nil || len(list) == 0 {
		l.failed[adapterID] = time.Now()
	}
	l.mu.Unlock()
	close(look.done)
	if len(list) > 0 {
		a.emit("chat:known-models", map[string]any{"adapterId": adapterID})
	}
	return look.models
}

func (a *App) modelsKnown(adapterID string) []chat.ModelInfo {
	if list := a.chatCatalog.KnownModels(adapterID); list != nil {
		return list
	}
	return []chat.ModelInfo{}
}

func lookForModels(provider core.ChatProvider, env core.EnvChange) ([]core.ChatModel, error) {
	type answer struct {
		models []core.ChatModel
		err    error
	}
	out := make(chan answer, 1)
	go func() {
		conn, err := provider.StartChat(core.ChatStartOptions{
			Cwd: os.TempDir(), Env: env, PermissionMode: chat.ModePlan, ReadOnly: true, Probe: true,
		}, modelLookHost{})
		if err != nil {
			out <- answer{err: err}
			return
		}
		models, err := conn.ListModels()
		conn.Close()
		out <- answer{models, err}
	}()
	select {
	case got := <-out:
		return got.models, got.err
	case <-time.After(modelLookTime):
		// It closes itself once it has answered.
		return nil, errors.New("it took too long to say")
	}
}

// startModelLooks asks the agents that are on and installed, once the app is up.
func (a *App) startModelLooks() {
	time.AfterFunc(modelLookDelay, a.lookForMissingModels)
}

// lookForMissingModels asks each agent that hasn't said what it offers, one after
// another so they don't all start at once.
func (a *App) lookForMissingModels() {
	if a.shuttingDown || a.chatCatalog == nil {
		return
	}
	for _, it := range agentcli.CLIInstalls(false) {
		if a.shuttingDown {
			return
		}
		if it.Installed && !a.isProviderDisabled(it.AdapterID) {
			a.ChatDiscoverModels(it.AdapterID)
		}
	}
}

// modelLookHost takes in nothing: a look is only for the models.
type modelLookHost struct{}

func (modelLookHost) UpsertItem(chat.Item)                     {}
func (modelLookHost) SetWorking(bool)                          {}
func (modelLookHost) SetMeta(core.ChatMeta)                    {}
func (modelLookHost) SetResumeID(string)                       {}
func (modelLookHost) SetCommands([]core.ChatCommand)           {}
func (modelLookHost) SetContext(int, int)                      {}
func (modelLookHost) SetSuggestion(string)                     {}
func (modelLookHost) SetBackgroundTasks([]chat.BackgroundTask) {}
func (modelLookHost) Closed(string)                            {}
func (modelLookHost) RequestApproval(core.ChatApproval, <-chan struct{}) (core.ChatApprovalResponse, error) {
	return core.ChatApprovalResponse{Decision: "deny"}, nil
}
