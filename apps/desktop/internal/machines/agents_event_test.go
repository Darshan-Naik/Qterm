package machines

import (
	"encoding/json"
	"testing"
)

// What changed there is the machine's own page's to read again, by its id.
func TestAMachinesSharedServersChangingIsToldByItsId(t *testing.T) {
	var got []string
	m := &Manager{opts: Options{Event: func(name string, data json.RawMessage) { got = append(got, name+" "+string(data)) }}}
	(&machine{names: names{id: "devbox"}, m: m}).onEvent("shared-mcp:changed", nil)
	if len(got) != 1 || got[0] != AgentsEvent+` "devbox"` {
		t.Fatalf("told %v", got)
	}
}
