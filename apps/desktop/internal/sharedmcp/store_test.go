package sharedmcp

import (
	"os"
	"reflect"
	"strings"
	"sync"
	"testing"

	"qterm/internal/agentcli/core"
)

func TestAnEmptyValueKeepsTheKeyThatIsThere(t *testing.T) {
	s := testStore(t)
	server := share(t, s, "Files", core.MCPServer{Command: "files", Env: map[string]string{"KEY": "one", "OTHER": "two"}, URL: ""})
	got, err := s.Save(server.ID, "Files", core.MCPServer{Command: "files", Env: map[string]string{"KEY": "", "NEW": "three"}})
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]string{"KEY": "one", "NEW": "three"}
	if !reflect.DeepEqual(got.Config.Env, want) {
		t.Fatalf("env = %v", got.Config.Env)
	}
	if again, _ := s.Get(server.ID); !reflect.DeepEqual(again, got) {
		t.Fatalf("saved %+v, returned %+v", again, got)
	}
}

func TestANewAddressNeedsANewSignIn(t *testing.T) {
	_, s, server := lockedFake(t)
	if err := signInTo(t, s, server.ID); err != nil {
		t.Fatal(err)
	}
	moved, err := s.Save(server.ID, "Fake", core.MCPServer{URL: "https://elsewhere.example/mcp"})
	if err != nil || s.SignedIn(moved) || moved.OAuth {
		t.Fatalf("moved %+v, %v", moved, err)
	}
	if _, err := os.Stat(s.authPath(server.ID)); !os.IsNotExist(err) {
		t.Fatalf("the sign-in is still there: %v", err)
	}
}

func TestNamesAgentsCanTake(t *testing.T) {
	for name, want := range map[string]string{
		"Linear": "Linear", "my server (work)": "my_server_work", "a__b": "a_b", "_x_": "x", "Grüße": "Gr_e", "a-b": "a-b", "…": "",
	} {
		if got := WireName(name); got != want {
			t.Errorf("%q is %q, want %q", name, got, want)
		}
	}
}

func TestServersThatCantBeSaved(t *testing.T) {
	s := testStore(t)
	share(t, s, "Linear Work", core.MCPServer{URL: "https://a.example"})
	for _, tc := range []struct {
		name   string
		config core.MCPServer
		want   string
	}{
		{"", core.MCPServer{Command: "x"}, "a name"},
		{"…", core.MCPServer{Command: "x"}, "letters"},
		{"Qterm", core.MCPServer{Command: "x"}, "app’s own"},
		{"linear_work", core.MCPServer{Command: "x"}, "already"},
		{"x", core.MCPServer{}, "command"},
		{"x", core.MCPServer{Type: "http"}, "address"},
		{"x", core.MCPServer{URL: "file:///etc/passwd"}, "https://"},
		{"x", core.MCPServer{URL: "https://"}, "https://"},
		{"x", core.MCPServer{Type: "ws", URL: "wss://a"}, "not \"ws\""},
		{"x", core.MCPServer{URL: "https://a", Headers: map[string]string{"A B": "c"}}, "header"},
		{"x", core.MCPServer{URL: "https://a", Headers: map[string]string{"A": "c\r\nEvil: 1"}}, "header"},
		{"x", core.MCPServer{Command: "x", Env: map[string]string{"A=B": "c"}}, "variable"},
	} {
		if _, err := s.Save("", tc.name, tc.config); err == nil || !strings.Contains(err.Error(), tc.want) {
			t.Errorf("%q %+v: %v, want %q", tc.name, tc.config, err, tc.want)
		}
	}
	if list, _ := s.List(); len(list) != 1 {
		t.Fatalf("saved %d", len(list))
	}
}

func TestChangesAtOnceAreAllKept(t *testing.T) {
	s := testStore(t)
	var all sync.WaitGroup
	for _, name := range strings.Split("a b c d e f g h", " ") {
		// Each as another process would have it.
		all.Go(func() {
			if _, err := (&Store{dir: s.dir}).Save("", name, core.MCPServer{Command: name}); err != nil {
				t.Error(err)
			}
		})
	}
	all.Wait()
	if list, err := s.List(); err != nil || len(list) != 8 {
		t.Fatalf("kept %d, %v", len(list), err)
	}
}

func TestAFileThatCantBeReadIsLeftAlone(t *testing.T) {
	s := testStore(t)
	share(t, s, "a", core.MCPServer{Command: "a"})
	if err := os.WriteFile(s.serversPath(), []byte(`[{"secret"`), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Save("", "b", core.MCPServer{Command: "b"}); err == nil || strings.Contains(err.Error(), "secret") {
		t.Fatalf("err = %v", err)
	}
	if b, _ := os.ReadFile(s.serversPath()); string(b) != `[{"secret"` {
		t.Fatalf("now has %s", b)
	}
}

func TestSettingsMayNameTheUsersVariables(t *testing.T) {
	env := []string{"KEY=k", "EMPTY="}
	for in, want := range map[string]string{
		"Bearer ${KEY}": "Bearer k", "${env:KEY}": "k", "${NONE:-x}": "x", "${NONE}": "${NONE}", "$KEY": "$KEY", "a${EMPTY}b": "ab",
	} {
		if got := expand(in, func(k string) (string, bool) { return envOf(env, k) }); got != want {
			t.Errorf("%q is %q, want %q", in, got, want)
		}
	}
}
