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
			if a.RelayPath() != "" && !caps.List {
				t.Fatalf("%s has a Qterm plugin but lists no tools", a.ID())
			}
			if caps.List != (len(caps.Kinds) > 0) {
				t.Fatalf("%s lists %v but has kinds %v", a.ID(), caps.List, caps.Kinds)
			}
		})
	}
}
