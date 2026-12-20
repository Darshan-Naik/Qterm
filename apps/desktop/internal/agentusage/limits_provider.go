package agentusage

// limitsProvider reports live limits only (no transcripts on disk), for
// agents whose usage lives behind an account API.
type limitsProvider struct {
	ids   []string
	key   string
	fetch func() *Limits
}

func (p limitsProvider) IDs() []string { return p.ids }

func (p limitsProvider) Fill(r *Report, ref AdapterRef) {
	r.Limits = p.Limits(ref)
}

func (p limitsProvider) Limits(ref AdapterRef) *Limits {
	return liveLimits.get(p.key, ref.Fresh, p.fetch)
}

func init() {
	Register(limitsProvider{ids: []string{"cursor"}, key: "cursor", fetch: fetchCursorLimits})
	Register(limitsProvider{ids: []string{"gemini"}, key: "gemini", fetch: fetchGeminiLimits})
	Register(limitsProvider{ids: []string{"grok"}, key: "grok", fetch: fetchGrokLimits})
	Register(limitsProvider{ids: []string{"copilot"}, key: "copilot", fetch: fetchCopilotLimits})
	Register(limitsProvider{ids: []string{"kimi"}, key: "kimi", fetch: fetchKimiLimits})
	Register(limitsProvider{ids: []string{"dsh"}, key: "deepseek", fetch: fetchDeepSeekLimits})
	Register(limitsProvider{ids: []string{"minimax-code"}, key: "minimax", fetch: fetchMiniMaxLimits})
	Register(limitsProvider{ids: []string{"zcode"}, key: "zcode", fetch: fetchZCodeLimits})
}
