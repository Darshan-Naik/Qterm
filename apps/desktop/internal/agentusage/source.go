package agentusage

import (
	"context"
	"strings"
	"time"
)

// Source reads one agent's usage. A new one is a file beside the others and
// a row in the table.
type Source struct {
	// IDs are the adapters it answers for.
	IDs []string
	// Scan totals the tokens in the agent's own records; nil when it keeps
	// none. It may leave limits it found there, which a live read replaces.
	Scan func(r *Report, m *Machine)
	// Limits asks the provider how much of the plan is used. No limits and no
	// error means there are none to show (signed out, a plan without any); an
	// error keeps the last reading.
	Limits func(ctx context.Context, m *Machine, ref AdapterRef) (*Limits, error)
	// Credentials are the files, under the home folder, a login rewrites.
	Credentials []string
	// Every spaces out reads nobody asked for, for a CLI slow to answer.
	Every time.Duration
	// Always gives it a report before there is anything to show in one.
	Always bool
}

var sources = []Source{
	{IDs: []string{"claude"}, Scan: scanClaude, Limits: claudeLimits, Credentials: []string{".claude/.credentials.json"}, Always: true},
	{IDs: []string{"codex"}, Scan: scanCodex, Limits: codexLimits, Credentials: []string{".codex/auth.json"}, Always: true},
	{IDs: []string{"agy", "antigravity"}, Scan: scanAntigravity, Limits: antigravityLimits, Every: 5 * time.Minute, Always: true},
	{IDs: []string{"cursor"}, Limits: cursorLimits, Credentials: []string{".cursor/auth.json"}},
	{IDs: []string{"gemini"}, Limits: geminiLimits, Credentials: []string{".gemini/oauth_creds.json"}},
	{IDs: []string{"grok"}, Limits: grokLimits, Credentials: []string{".grok/auth.json"}},
	{IDs: []string{"copilot"}, Limits: copilotLimits, Credentials: []string{".copilot/config.json"}},
	{IDs: []string{"opencode", "opencode2"}, Scan: scanOpenCode, Limits: openCodeLimits, Credentials: []string{".local/share/opencode/auth.json"}},
	{IDs: []string{"kimi"}, Limits: kimiLimits, Credentials: []string{".kimi-code/credentials", ".kimi/credentials"}},
	{IDs: []string{"muse"}, Scan: scanMuse, Limits: museLimits},
	{IDs: []string{"pi"}, Scan: scanPi},
	{IDs: []string{"dsh"}, Limits: deepSeekLimits},
	{IDs: []string{"minimax-code"}, Limits: miniMaxLimits},
	{IDs: []string{"zcode"}, Limits: zcodeLimits},
}

func sourceFor(list []Source, adapterID string) (Source, bool) {
	id := strings.ToLower(strings.TrimSpace(adapterID))
	for _, s := range list {
		for _, known := range s.IDs {
			if known == id {
				return s, true
			}
		}
	}
	return Source{}, false
}

// Reports says whether an agent's usage can be read at all.
func Reports(adapterID string) bool {
	_, ok := sourceFor(sources, adapterID)
	return ok
}
