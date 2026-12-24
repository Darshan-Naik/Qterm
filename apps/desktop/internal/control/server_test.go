package control

import (
	"bufio"
	"encoding/json"
	"net"
	"os"
	"path/filepath"
	"testing"
	"time"
)

// slowHost makes wait_session block until released, to prove one slow call
// doesn't hold up others on the same connection.
type slowHost struct {
	*roleHost
	release chan struct{}
}

func (h slowHost) WaitSession(string, map[string]any) (any, error) {
	<-h.release
	return map[string]any{"ok": true}, nil
}

// shortTempDir keeps the socket path under the unix socket length limit.
func shortTempDir(t *testing.T) string {
	t.Helper()
	dir, err := os.MkdirTemp("/tmp", "qctl")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.RemoveAll(dir) })
	return dir
}

func TestServer_ListAllowedAndConcurrentCalls(t *testing.T) {
	host := slowHost{roleHost: newRoleHost(), release: make(chan struct{})}
	srv := NewServer(shortTempDir(t), host)
	if err := srv.Start(); err != nil {
		t.Fatal(err)
	}
	defer srv.Stop()
	if info, err := os.Stat(srv.Path()); err != nil || info.Mode().Perm() != 0o600 {
		t.Fatalf("socket perms: %v %v", info, err)
	}
	if filepath.Base(srv.Path()) != SocketName {
		t.Fatalf("path %s", srv.Path())
	}

	conn, err := net.Dial("unix", srv.Path())
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	send := func(req Request) {
		raw, _ := json.Marshal(req)
		if _, err := conn.Write(append(raw, '\n')); err != nil {
			t.Fatal(err)
		}
	}
	replies := make(chan Response, 8)
	go func() {
		r := bufio.NewReader(conn)
		for {
			line, err := r.ReadBytes('\n')
			if err != nil {
				return
			}
			var resp Response
			if json.Unmarshal(line, &resp) == nil {
				replies <- resp
			}
		}
	}()
	next := func() Response {
		select {
		case r := <-replies:
			return r
		case <-time.After(3 * time.Second):
			t.Fatal("no reply")
			return Response{}
		}
	}

	// A slow call first, then fast ones that must not wait behind it.
	send(Request{ID: "slow", Tool: "wait_session", CallerSessionID: "user", Args: map[string]any{"sessionId": "s"}})
	send(Request{ID: "list", Tool: listRequest, CallerSessionID: "bot"})
	got := next()
	if got.ID != "list" || !got.OK {
		t.Fatalf("list reply %+v", got)
	}
	list, _ := got.Result.([]any)
	seen := map[string]bool{}
	for _, item := range list {
		m, _ := item.(map[string]any)
		name, _ := m["name"].(string)
		seen[name] = true
	}
	if !seen["bot_dispatch"] || seen["team_roster"] || !seen["close_session"] {
		t.Fatalf("bot list wrong: %v", seen)
	}

	send(Request{ID: "allowed", Tool: allowedRequest, CallerSessionID: "bot",
		Args: map[string]any{"tools": []any{"write_terminal", "get_terminal_id", "team_roster"}}})
	got = next()
	allowed, _ := got.Result.([]any)
	if got.ID != "allowed" || len(allowed) != 2 || allowed[0] != "write_terminal" || allowed[1] != "get_terminal_id" {
		t.Fatalf("allowed reply %+v", got)
	}

	send(Request{ID: "stranger", Tool: listRequest, CallerSessionID: "nobody"})
	got = next()
	if l, _ := got.Result.([]any); got.ID != "stranger" || len(l) != 0 {
		t.Fatalf("unknown caller got tools: %+v", got)
	}

	send(Request{ID: "refused", Tool: "team_finish", CallerSessionID: "member"})
	got = next()
	if got.ID != "refused" || got.OK || got.Error == "" {
		t.Fatalf("refusal %+v", got)
	}

	close(host.release)
	got = next()
	if got.ID != "slow" || !got.OK {
		t.Fatalf("slow reply %+v", got)
	}
}

// A restart overlaps: the new app listens before the old one has quit.
func TestServer_StoppingLeavesALaterServersSocket(t *testing.T) {
	dir := shortTempDir(t)
	first, second := NewServer(dir, newRoleHost()), NewServer(dir, newRoleHost())
	for _, s := range []*Server{first, second} {
		if err := s.Start(); err != nil {
			t.Fatal(err)
		}
	}
	first.Stop()
	conn, err := net.Dial("unix", second.Path())
	if err != nil {
		t.Fatalf("the running server can't be reached: %v", err)
	}
	_ = conn.Close()
	second.Stop()
	if _, err := os.Lstat(second.Path()); !os.IsNotExist(err) {
		t.Fatalf("socket left behind: %v", err)
	}
}
