// Package sessionlaunch creates agent sessions and delivers first prompts.
package sessionlaunch

import (
	"strings"

	"qterm/internal/config"
)

// ViewCLI / ViewChat are how a session is shown.
const (
	ViewCLI  = "cli"
	ViewChat = "chat"
)

// KindAgent / KindTerminal classify a session.
const (
	KindAgent    = "agent"
	KindTerminal = "terminal"
)

// Spec describes a new agent session to create.
type Spec struct {
	ID        string // set when something has to point at the session first
	ProjectID string
	Name      string
	NameFixed bool // the name was chosen for it: no title taken from its prompts
	Cwd       string
	AdapterID string
	// AccountID is which of the agent's accounts it runs on: empty for the one in
	// use, config.OwnAccount for the CLI's own login.
	AccountID string
	View      string // cli | chat; empty = cli
	ParentID  string
	CreatedBy string // "agent" when spawned by control tools
	// NewChat is a chat the user starts themselves, from the New tab or Quick
	// Entry. Only these start in config.DefaultChatMode: a link, a hand-off or a
	// team's lead asks first unless the user has picked a mode for the agent.
	NewChat    bool
	ScheduleID string
	BotID      string
	ExtraArgs  string
	ResumeID   string
	// Earlier is what was said before ResumeID's conversation, with other
	// agents (a fork shares it with the session it was made from).
	Earlier     []config.EarlierConversation
	ExtensionID string // the app extension that started it
	Background  bool   // an extension's background run
	// Delegated is the work another session gives it, if one does.
	Delegated *config.DelegatedTask
	// BotRun is set on what a bot starts in a project.
	BotRun *config.BotRun
}

// NormalizeView returns cli or chat.
func NormalizeView(view string) string {
	if strings.EqualFold(strings.TrimSpace(view), ViewChat) {
		return ViewChat
	}
	return ViewCLI
}

// DefaultName builds "adapter N" style names.
func DefaultName(adapterID string, sameAdapterCount int) string {
	id := strings.TrimSpace(adapterID)
	if id == "" {
		id = "agent"
	}
	if sameAdapterCount < 0 {
		sameAdapterCount = 0
	}
	return id + " " + itoa(sameAdapterCount+1)
}

func itoa(n int) string {
	if n == 0 {
		return "0"
	}
	var b [12]byte
	i := len(b)
	for n > 0 {
		i--
		b[i] = byte('0' + n%10)
		n /= 10
	}
	return string(b[i:])
}
