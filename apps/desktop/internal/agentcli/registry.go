package agentcli

import (
	"qterm/internal/agentcli/cli/agy"
	"qterm/internal/agentcli/cli/catalog"
	"qterm/internal/agentcli/cli/claude"
	"qterm/internal/agentcli/cli/codex"
	"qterm/internal/agentcli/cli/cursor"
	"qterm/internal/agentcli/cli/gemini"
	"qterm/internal/agentcli/cli/grok"
	"qterm/internal/agentcli/cli/plain"
	"qterm/internal/agentcli/core"
)

// The registered adapters, in the order pickers list them and the first
// installed one becomes the default. Adapters hold no state, so one set
// serves the whole app.
var (
	adapters = append(append([]core.Adapter{
		claude.New(),
		codex.New(),
		gemini.New(),
		grok.New(),
		agy.New(),
		cursor.New(),
	}, catalog.Adapters()...), plain.New())
	adaptersByID = indexAdapters(adapters)
)

func indexAdapters(list []core.Adapter) map[string]core.Adapter {
	out := make(map[string]core.Adapter, len(list))
	for _, a := range list {
		if _, dup := out[a.ID()]; dup {
			panic("agentcli: two adapters called " + a.ID())
		}
		out[a.ID()] = a
	}
	return out
}

// All returns every registered CLI adapter.
func All() []core.Adapter { return append([]core.Adapter(nil), adapters...) }

// Find returns an adapter by id.
func Find(id string) (core.Adapter, bool) {
	a, ok := adaptersByID[id]
	return a, ok
}

// FindBySource returns an adapter by hook source id.
func FindBySource(source string) (core.Adapter, bool) { return Find(source) }
