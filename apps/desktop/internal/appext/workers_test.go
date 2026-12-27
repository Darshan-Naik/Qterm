package appext

import (
	"bufio"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// startScript runs an extension whose main.mjs is script, once it is ready.
func startScript(t *testing.T, manifest, script string) *Manager {
	t.Helper()
	if _, err := exec.LookPath("node"); err != nil {
		t.Skip("node is not installed")
	}
	dir := writeExt(t, t.TempDir(), "script", manifest)
	if err := os.WriteFile(filepath.Join(dir, "main.mjs"), []byte(script), 0o644); err != nil {
		t.Fatal(err)
	}
	persist := &memPersist{records: map[string]Record{
		"script": {ID: "script", Enabled: true, Source: Source{Kind: "link", Location: dir}, Granted: []string{"files:read"}, BackgroundGranted: true},
	}}
	m, err := NewManager(t.TempDir(), persist, nil)
	if err != nil {
		t.Fatal(err)
	}
	m.loadLocked("script")
	t.Cleanup(m.workers.StopAll)
	for deadline := time.Now().Add(10 * time.Second); time.Now().Before(deadline); time.Sleep(20 * time.Millisecond) {
		if info := m.registry.InfoOf("script"); info != nil && info.Background == "running" {
			return m
		}
	}
	t.Fatalf("script never started: %+v", m.Logs("script"))
	return nil
}

func TestCommandRepliesAreNeverTakenForTimeouts(t *testing.T) {
	m := startScript(t,
		`{"manifestVersion":1,"id":"script","name":"S","version":"1","main":"main.mjs","contributes":{"commands":[{"id":"ping","title":"Ping"}]}}`,
		`export default (q) => q.commands.register('ping', () => 'pong');`)
	for i := 0; i < 50; i++ {
		got, err := m.RunCommand("script", "ping", nil)
		if err != nil || got != "pong" {
			t.Fatalf("call %d: %v %v", i, got, err)
		}
	}
}

func TestToolsAreListedOnceAnsweredAndSayWhoCalled(t *testing.T) {
	m := startScript(t,
		`{"manifestVersion":1,"id":"script","name":"S","version":"1","main":"main.mjs","capabilities":["agent:tools","files:read"],"contributes":{"tools":[
			{"name":"who","description":"Who called"},{"name":"unanswered","description":"Nobody"}]}}`,
		`export default (q) => q.tools.register('who', (args, context) => context);`)
	m.persist.UpdateRecord("script", func(r *Record) { r.Granted = []string{"agent:tools"} })
	tools := m.ListAgentTools()
	if len(tools) != 1 || tools[0].Name != "who" {
		t.Fatalf("tools %+v", tools)
	}
	project := "p1"
	got, err := m.RunAgentTool("ext_script__who", nil, ToolCaller{SessionID: "s1", ProjectID: &project})
	if err != nil {
		t.Fatal(err)
	}
	who, _ := got.(map[string]any)
	if who["sessionId"] != "s1" || who["projectId"] != "p1" || who["cwd"] != nil {
		t.Fatalf("context %v", got)
	}
}

func TestRequestWaitsForAScriptStillStarting(t *testing.T) {
	m := startScript(t,
		`{"manifestVersion":1,"id":"script","name":"S","version":"1","main":"main.mjs"}`,
		`export default async (q) => {
			await new Promise((r) => setTimeout(r, 300));
			q.commands.register('ping', () => 'pong');
		};`)
	first := m.registry.WorkerOf("script")
	m.workers.Stop("script")
	<-first.done
	states := make(chan string, 16)
	m.OnChanged = func(list []Info) { states <- list[0].Background }
	m.workers.Start("script")
	if m.registry.WorkerOf("script").Ready() {
		t.Fatal("ready at once")
	}
	if got, err := m.RunCommand("script", "ping", nil); err != nil || got != "pong" {
		t.Fatalf("%v %v", got, err)
	}
	if got := <-states; got != "running" {
		t.Fatalf("said %q", got)
	}
	// Gone by itself: said too.
	_ = m.registry.WorkerOf("script").cmd.Process.Kill()
	if got := <-states; got != "failed" {
		t.Fatalf("said %q", got)
	}
}

func TestAStuckScriptHoldsNobodyUp(t *testing.T) {
	m := startScript(t,
		`{"manifestVersion":1,"id":"script","name":"S","version":"1","main":"main.mjs"}`,
		`export default (q) => q.events.on('spin', () => { for (;;); });`)
	m.workers.Emit("script", "spin", nil)
	payload := make([]byte, 64*1024)
	done := make(chan struct{})
	go func() {
		for i := 0; i < 3*outboxMaxEvents; i++ {
			m.EmitEvent("news", payload[:i%1024], "")
		}
		m.workers.Emit("script", "big", payload)
		m.workers.Stop("script")
		close(done)
	}()
	select {
	case <-done:
	case <-time.After(10 * time.Second):
		t.Fatal("waited on a script that isn't reading")
	}
	// Quitting now mustn't leave it spinning with the app gone.
	m.workers.StopAll()
	if out, _ := exec.Command("pgrep", "-f", m.workers.script).Output(); len(out) > 0 {
		t.Fatalf("still running: %s", out)
	}
}

func TestScriptsACrashLeftBehindAreEnded(t *testing.T) {
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("node is not installed")
	}
	w := &Workers{script: filepath.Join(t.TempDir(), "worker.mjs")}
	if err := os.WriteFile(w.script, []byte("for (;;);"), 0o644); err != nil {
		t.Fatal(err)
	}
	// Started by a shell that is gone at once, as after a crash.
	if err := exec.Command("/bin/sh", "-c", `"$0" "$1" >/dev/null 2>&1 &`, node, w.script).Run(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = exec.Command("pkill", "-9", "-f", w.script).Run() })
	running := func() bool { return exec.Command("pgrep", "-f", w.script).Run() == nil }
	for deadline := time.Now().Add(3 * time.Second); !running() && time.Now().Before(deadline); {
		time.Sleep(20 * time.Millisecond)
	}
	w.killLeftovers()
	for deadline := time.Now().Add(3 * time.Second); running(); time.Sleep(20 * time.Millisecond) {
		if time.Now().After(deadline) {
			t.Fatal("still running")
		}
	}
}

func TestReadLinesSkipsOnlyTheLongOne(t *testing.T) {
	var got []string
	long := 0
	in := "one\n" + strings.Repeat("x", 300_000) + "\ntwo\nthree"
	readLines(strings.NewReader(in), 200_000, func(b []byte) { got = append(got, strings.TrimSpace(string(b))) }, func() { long++ })
	if long != 1 || strings.Join(got, ",") != "one,two,three" {
		t.Fatalf("got %v, %d too long", got, long)
	}
}

func TestAWorkerDoesNotOutliveTheApp(t *testing.T) {
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("node is not installed")
	}
	dir := t.TempDir()
	script, tidied := filepath.Join(dir, "main.mjs"), filepath.Join(dir, "tidied")
	// One that keeps itself busy, and puts its things away when stopped.
	if err := os.WriteFile(script, []byte(`import { writeFileSync } from "node:fs";
export default () => { setInterval(() => {}, 1000); };
export const deactivate = () => writeFileSync(new URL("./tidied", import.meta.url), "");
`), 0o644); err != nil {
		t.Fatal(err)
	}
	cmd := exec.Command(node, "worker.mjs")
	stdin, err := cmd.StdinPipe()
	if err != nil {
		t.Fatal(err)
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		t.Fatal(err)
	}
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	fmt.Fprintf(stdin, "{\"type\":\"init\",\"extensionId\":\"x\",\"version\":\"1\",\"dir\":%q,\"main\":%q}\n", dir, script)
	if line, err := bufio.NewReader(stdout).ReadString('\n'); err != nil || !strings.Contains(line, "ready") {
		t.Fatalf("got %q %v", line, err)
	}
	done := make(chan struct{})
	go func() { _ = cmd.Wait(); close(done) }()
	// What a crash looks like from here: the other end is just gone.
	_ = stdin.Close()
	select {
	case <-done:
	case <-time.After(5 * time.Second):
		_ = cmd.Process.Kill()
		t.Fatal("still running with nobody to talk to")
	}
	if _, err := os.Stat(tidied); err != nil {
		t.Fatal("had no chance to put its things away")
	}
}
