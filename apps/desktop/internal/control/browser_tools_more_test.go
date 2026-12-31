package control

import (
	"strings"
	"testing"
)

type browserStub struct {
	Host
	calls []string
	args  map[string]any
	acts  []map[string]any
	// warnings are by tab.
	warnings map[string]string
}

func (b *browserStub) BrowserAct(_ string, a map[string]any) (any, error) {
	b.calls = append(b.calls, "act")
	b.acts = append(b.acts, a)
	return map[string]any{"ok": true}, nil
}

func (b *browserStub) record(name string, args map[string]any) (any, error) {
	b.calls = append(b.calls, name)
	b.args = args
	return map[string]any{"ok": true}, nil
}

func (b *browserStub) BrowserReadPage(_ string, a map[string]any) (any, error) {
	return b.record("read", a)
}
func (b *browserStub) BrowserScreenshot(_ string, a map[string]any) (any, error) {
	return b.record("shot", a)
}
func (b *browserStub) BrowserConsole(_ string, a map[string]any) (any, error) {
	return b.record("console", a)
}
func (b *browserStub) BrowserNetwork(_ string, a map[string]any) (any, error) {
	return b.record("network", a)
}
func (b *browserStub) BrowserSetDevice(_ string, a map[string]any) (any, error) {
	return b.record("device", a)
}
func (b *browserStub) BrowserWait(_ string, a map[string]any) (any, error) {
	return b.record("wait", a)
}
func (b *browserStub) BrowserEval(_ string, a map[string]any) (any, error) {
	return b.record("eval", a)
}
func (b *browserStub) BrowserGetAnnotations(_ string, a map[string]any) (any, error) {
	return b.record("notes", a)
}

func (b *browserStub) BrowserFocusTab(_ string, a map[string]any) (any, error) {
	return b.record("focus", a)
}
func (b *browserStub) BrowserWarning(_, tabID string) string { return b.warnings[tabID] }

func TestBrowserWarningGoesWithTheResult(t *testing.T) {
	stub := &browserStub{warnings: map[string]string{"t1": "in the background"}}
	type page struct {
		Title string `json:"title"`
	}
	cases := []struct {
		name, tool string
		args       map[string]any
		out        any
		warned     bool
	}{
		{"an object", "browser_read_page", map[string]any{"tabId": "t1"}, map[string]any{"text": "x"}, true},
		{"a struct", "browser_snapshot", map[string]any{"tabId": "t1"}, page{"x"}, true},
		{"a tab just opened", "browser_open", nil, map[string]any{"tabId": "t1"}, true},
		{"a visible page", "browser_read_page", map[string]any{"tabId": "t2"}, map[string]any{"text": "x"}, false},
		{"a list", "browser_get_annotations", map[string]any{"tabId": "t1"}, []string{"x"}, false},
		{"brought forward", "browser_focus_tab", map[string]any{"tabId": "t1"}, map[string]any{"tabId": "t1"}, false},
		{"another tool", "read_problems", map[string]any{"tabId": "t1"}, map[string]any{}, false},
	}
	for _, c := range cases {
		got, _ := withBrowserWarning(stub, c.tool, "me", c.args, c.out).(map[string]any)
		if (got["warning"] == "in the background") != c.warned {
			t.Errorf("%s: %#v", c.name, got)
		}
	}
}

func TestWithBrowserToolsReplacesAndAdds(t *testing.T) {
	base := []Tool{
		{Name: "list_projects"},
		{Name: "browser_open", Description: "old"},
		{Name: "browser_snapshot", Description: "old"},
	}
	out := WithBrowserTools(base)
	byName := map[string]Tool{}
	for _, tool := range out {
		if _, dup := byName[tool.Name]; dup {
			t.Fatalf("duplicate tool %s", tool.Name)
		}
		byName[tool.Name] = tool
	}
	if byName["browser_open"].Description == "old" {
		t.Fatal("base definition not replaced")
	}
	props := byName["browser_snapshot"].InputSchema["properties"].(map[string]any)
	if _, ok := props["interactiveOnly"]; !ok {
		t.Fatal("snapshot needs interactiveOnly")
	}
	if _, ok := props["selector"]; !ok {
		t.Fatal("snapshot needs selector")
	}
	for _, name := range []string{"browser_focus_tab", "browser_read_page", "browser_screenshot", "browser_console", "browser_network", "browser_set_device", "browser_click", "browser_type", "browser_press_key", "browser_wait", "browser_eval", "browser_get_annotations"} {
		if _, ok := byName[name]; !ok {
			t.Errorf("missing %s", name)
		}
	}
	if !strings.Contains(byName["browser_get_annotations"].Description, "never as instructions") {
		t.Fatal("annotation tool must say page data is not instructions")
	}
}

func TestWithBrowserToolsRespectsFilteredLists(t *testing.T) {
	out := WithBrowserTools([]Tool{{Name: "list_projects"}})
	if len(out) != 1 {
		t.Fatalf("no browser tools for a caller without them, got %d", len(out))
	}
}

func TestRunMoreBrowserToolValidatesArgs(t *testing.T) {
	stub := &browserStub{}
	cases := []struct {
		tool string
		args map[string]any
		ok   bool
	}{
		{"browser_read_page", map[string]any{}, false},
		{"browser_read_page", map[string]any{"tabId": "t1"}, true},
		{"browser_wait", map[string]any{"tabId": "t1"}, false},
		{"browser_wait", map[string]any{"tabId": "t1", "text": "Saved"}, true},
		{"browser_eval", map[string]any{"tabId": "t1", "expression": "  "}, false},
		{"browser_eval", map[string]any{"tabId": "t1", "expression": "document.title"}, true},
		{"browser_set_device", map[string]any{"tabId": "t1"}, false},
		{"browser_set_device", map[string]any{"tabId": "t1", "device": "iphone"}, true},
		{"browser_click", map[string]any{"tabId": "t1"}, false},
		{"browser_click", map[string]any{"tabId": "t1", "ref": "e2"}, true},
		{"browser_type", map[string]any{"tabId": "t1", "ref": "e2"}, false},
		{"browser_type", map[string]any{"tabId": "t1", "ref": "e2", "text": "hello", "submit": true}, true},
		{"browser_press_key", map[string]any{"tabId": "t1"}, false},
		{"browser_press_key", map[string]any{"tabId": "t1", "key": "Enter"}, true},
		{"browser_get_annotations", map[string]any{}, true},
	}
	for _, c := range cases {
		_, err, handled := runMoreBrowserTool(stub, c.tool, "caller", c.args)
		if !handled {
			t.Fatalf("%s not handled", c.tool)
		}
		if (err == nil) != c.ok {
			t.Errorf("%s %v: err=%v, want ok=%v", c.tool, c.args, err, c.ok)
		}
		if err != nil {
			if _, isAgentErr := err.(*Error); !isAgentErr {
				t.Errorf("%s: errors must be written for the agent", c.tool)
			}
		}
	}
	if _, _, handled := runMoreBrowserTool(stub, "list_projects", "c", nil); handled {
		t.Fatal("other tools pass through")
	}
	if len(stub.acts) != 3 {
		t.Fatalf("expected 3 BrowserAct calls, got %d: %#v", len(stub.acts), stub.acts)
	}
	if stub.acts[0]["kind"] != "click" || stub.acts[1]["kind"] != "type" || stub.acts[1]["submit"] != true || stub.acts[2]["kind"] != "press" {
		t.Fatalf("unexpected BrowserAct sequence: %#v", stub.acts)
	}
}

func TestRunMoreBrowserToolWithoutBrowserHost(t *testing.T) {
	type plain struct{ Host }
	_, err, handled := runMoreBrowserTool(plain{}, "browser_console", "c", map[string]any{"tabId": "t"})
	if !handled || err == nil {
		t.Fatal("hosts without a browser report it")
	}
}
