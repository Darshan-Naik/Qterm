//go:build engine

package main

import (
	"bufio"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"qterm/internal/agentcli/core"
	"qterm/internal/sharedmcp"
)

// What an agent really starts: the built binary, told only which server to be.
func TestTheBuiltAppIsASharedServer(t *testing.T) {
	if testing.Short() {
		t.Skip("builds the app")
	}
	web := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("X-Key") != theKey {
			w.WriteHeader(http.StatusForbidden)
			return
		}
		var call struct {
			ID     any
			Method string
		}
		if json.NewDecoder(r.Body).Decode(&call) != nil || call.ID == nil {
			w.WriteHeader(http.StatusAccepted)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprintf(w, `{"jsonrpc":"2.0","id":%v,"result":{"protocolVersion":"2025-11-25","heard":%q}}`, call.ID, call.Method)
	}))
	defer web.Close()
	bin := filepath.Join(t.TempDir(), "qterm-host")
	if out, err := exec.Command("go", "build", "-tags", "engine", "-o", bin, ".").CombinedOutput(); err != nil {
		t.Fatalf("%v\n%s", err, out)
	}
	data := t.TempDir()
	server, err := sharedmcp.Open(data).Save("", "Web", core.MCPServer{URL: web.URL, Headers: map[string]string{"X-Key": theKey}})
	if err != nil {
		t.Fatal(err)
	}
	cmd := exec.Command(bin, sharedmcp.Command, server.ID)
	cmd.Env = []string{"HOME=" + t.TempDir(), "PATH=/usr/bin:/bin", sharedmcp.EnvDataDir + "=" + data}
	cmd.Stderr = os.Stderr
	in, _ := cmd.StdinPipe()
	out, _ := cmd.StdoutPipe()
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	stuck := time.AfterFunc(30*time.Second, func() { _ = cmd.Process.Kill() })
	defer stuck.Stop()
	answers := bufio.NewReader(out)
	for i, method := range []string{"initialize", "tools/list"} {
		fmt.Fprintf(in, "{\"jsonrpc\":\"2.0\",\"id\":%d,\"method\":%q,\"params\":{}}\n", i, method)
		if line, err := answers.ReadString('\n'); err != nil || !strings.Contains(line, fmt.Sprintf("%q", method)) || !strings.Contains(line, fmt.Sprintf(`"id":%d`, i)) {
			t.Fatalf("answered %q, %v", line, err)
		}
	}
	in.Close()
	if rest, _ := io.ReadAll(answers); len(rest) > 0 {
		t.Fatalf("and then %q", rest)
	}
	if err := cmd.Wait(); err != nil {
		t.Fatal(err)
	}
}
