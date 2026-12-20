package agentcli

import (
	"testing"

	"qterm/internal/agentcli/core"
)

func TestAllAdaptersImplementTooling(t *testing.T) {
	for _, a := range All() {
		t.Run(a.ID(), func(t *testing.T) {
			// Plain shell has no plugins/skills surface.
			if a.ID() == "plain" {
				if _, ok := a.(core.Tooling); ok {
					t.Fatalf("plain should not implement Tooling")
				}
				return
			}
			tooling, ok := a.(core.Tooling)
			if !ok {
				t.Fatalf("%s does not implement core.Tooling", a.ID())
			}
			caps := tooling.ToolsCaps()
			// Catalog CLIs that keep no skills or MCP config list nothing.
			if core.IsOptIn(a) && len(caps.Kinds) == 0 {
				return
			}
			if !caps.List {
				t.Fatalf("%s ToolsCaps.List = false", a.ID())
			}
			if len(caps.Kinds) == 0 {
				t.Fatalf("%s ToolsCaps.Kinds empty", a.ID())
			}
		})
	}
}
