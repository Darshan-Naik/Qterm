package appext

import (
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

// catalogHost is as much of the app as the catalog's scripts talk to.
type catalogHost struct {
	HostCallbacks
	mu       sync.Mutex
	told     []asked
	activity Activity
	blame    map[string]any
}

func (c *catalogHost) UIRequest(_, action string, params map[string]any) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.told = append(c.told, asked{action, params})
	return nil
}
func (c *catalogHost) last(action string) map[string]any {
	c.mu.Lock()
	defer c.mu.Unlock()
	for i := len(c.told) - 1; i >= 0; i-- {
		if c.told[i].action == action {
			return c.told[i].params
		}
	}
	return nil
}
func (c *catalogHost) GetActivity() Activity                { return c.activity }
func (c *catalogHost) GitBlame(string, string) (any, error) { return c.blame, nil }
func (c *catalogHost) RefreshEditor()                       {}
func (c *catalogHost) CloseExtensionWindows(string)         {}
func (c *catalogHost) GitCommit(string, string) (any, error) {
	return map[string]any{"author": "Asha", "email": "a@x.dev", "subject": "fix *it*", "url": "https://x.dev/c/1"}, nil
}

// runCatalog starts one of apps/extensions with everything it asks for.
func runCatalog(t *testing.T, id string, cb HostCallbacks) *Manager {
	t.Helper()
	if _, err := exec.LookPath("node"); err != nil {
		t.Skip("node is not installed")
	}
	dir, _ := filepath.Abs(filepath.Join(catalogDir, id))
	mf, err := ReadManifest(dir)
	if err != nil {
		t.Skip("not in the repo")
	}
	persist := &memPersist{records: map[string]Record{id: {
		ID: id, Enabled: true, Source: Source{Kind: "link", Location: dir}, Granted: mf.Capabilities, BackgroundGranted: true,
	}}}
	m, err := NewManager(t.TempDir(), persist, cb)
	if err != nil {
		t.Fatal(err)
	}
	m.loadLocked(id)
	t.Cleanup(m.workers.StopAll)
	<-m.registry.WorkerOf(id).settled
	if got := m.registry.BackgroundOf(id); got != "running" {
		t.Fatalf("%s is %s: %+v", id, got, m.Logs(id))
	}
	return m
}

func eventually(t *testing.T, what string, ok func() bool) {
	t.Helper()
	for deadline := time.Now().Add(5 * time.Second); time.Now().Before(deadline); time.Sleep(10 * time.Millisecond) {
		if ok() {
			return
		}
	}
	t.Fatalf("never: %s", what)
}

func TestCatalogGitBlame(t *testing.T) {
	hash := strings.Repeat("a", 40)
	c := &catalogHost{blame: map[string]any{
		"lines":   []any{hash, nil},
		"commits": map[string]any{hash: map[string]any{"hash": hash, "author": "Asha", "ts": time.Now().UnixMilli() - 3*3600_000, "summary": "fix it"}},
	}}
	m := runCatalog(t, "git-blame", c)
	note := m.LineNote(LineNoteRequest{ProjectID: "p", Path: "a.go", Line: 1, Version: 1})
	if note == nil || note.Text != "Asha, 3 hours ago · fix it" || !strings.Contains(note.Hover, "https://x.dev/c/1") {
		t.Fatalf("note %+v", note)
	}
	if note := m.LineNote(LineNoteRequest{ProjectID: "p", Path: "a.go", Line: 2, Version: 1}); note == nil || note.Text != "Not committed yet" {
		t.Fatalf("uncommitted %+v", note)
	}
	if said, err := m.RunCommand("git-blame", "toggle", nil); err != nil || said != "Line blame off" {
		t.Fatalf("%v %v", said, err)
	}
	if note := m.LineNote(LineNoteRequest{ProjectID: "p", Path: "a.go", Line: 1, Version: 1}); note != nil {
		t.Fatalf("still noting %+v", note)
	}
}

func TestCatalogAgentActivity(t *testing.T) {
	c := &catalogHost{activity: Activity{Input: []ActivityBucket{{SessionID: "s", Name: "S"}}}}
	m := runCatalog(t, "agent-activity", c)
	eventually(t, "one waiting", func() bool {
		l := c.last("setLabel")
		segs, _ := l["segments"].([]any)
		return len(segs) == 1 && segs[0].(map[string]any)["tone"] == "warning"
	})
	m.EmitEvent("activity.changed", Activity{Input: []ActivityBucket{}, Done: []ActivityBucket{}, Running: []ActivityBucket{}}, "workspace:read")
	eventually(t, "off the bar", func() bool { return c.last("setVisible")["visible"] == false })
}

func TestCatalogSystemUsage(t *testing.T) {
	c := &catalogHost{}
	runCatalog(t, "system-usage", c)
	eventually(t, "a reading", func() bool {
		text, _ := c.last("setLabel")["text"].(string)
		return strings.Contains(text, "% · ")
	})
}

func TestStarterRuns(t *testing.T) {
	c := &catalogHost{}
	dir, err := WriteStarter(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if _, err := exec.LookPath("node"); err != nil {
		t.Skip("node is not installed")
	}
	mf, _ := ReadManifest(dir)
	persist := &memPersist{records: map[string]Record{"starter": {
		ID: "starter", Enabled: true, Source: Source{Kind: "link", Location: dir}, Granted: mf.Capabilities, BackgroundGranted: true,
	}}}
	m, err := NewManager(t.TempDir(), persist, c)
	if err != nil {
		t.Fatal(err)
	}
	m.loadLocked("starter")
	t.Cleanup(m.workers.StopAll)
	if said, err := m.RunCommand("starter", "count-text", map[string]any{"text": "one two"}); err != nil || said != "2 words typed." {
		t.Fatalf("%v %v", said, err)
	}
	if got, err := m.RunAgentTool("ext_starter__save_note", map[string]any{"text": "hi"}, ToolCaller{}); err != nil {
		t.Fatalf("%v %v", got, err)
	}
}
