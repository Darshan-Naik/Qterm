package browser

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestActRequestNormalized(t *testing.T) {
	cases := []struct {
		name string
		in   ActRequest
		want ActRequest
		err  string
	}{
		{name: "no kind", in: ActRequest{}, err: "Need an action kind"},
		{name: "unknown kind", in: ActRequest{Kind: "fly"}, err: `Unknown action "fly"`},
		{name: "click needs an element", in: ActRequest{Kind: "click", Ref: " "}, err: `Give the element as "ref"`},
		{name: "type needs an element", in: ActRequest{Kind: "type", Text: "x"}, err: `Give the element as "ref"`},
		{name: "press needs a key", in: ActRequest{Kind: "press", Key: "  "}, err: "Need a key"},
		{name: "space is a key", in: ActRequest{Kind: "press", Key: " "}, want: ActRequest{Kind: "press", Key: " "}},
		{name: "trimmed", in: ActRequest{Kind: " Click ", Ref: " e3 "}, want: ActRequest{Kind: "click", Ref: "e3"}},
		{name: "page scrolls without an element", in: ActRequest{Kind: "scroll", DeltaY: 300}, want: ActRequest{Kind: "scroll", DeltaY: 300}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got, err := c.in.normalized()
			if c.err != "" {
				if err == nil || !strings.Contains(err.Error(), c.err) {
					t.Fatalf("err %v, want %q", err, c.err)
				}
				return
			}
			if err != nil || got != c.want {
				t.Fatalf("got %#v %v", got, err)
			}
		})
	}
}

func TestShownActionNeverSaysWhatWasTyped(t *testing.T) {
	for _, r := range []ActRequest{
		{Kind: "type", Text: "hunter2"},
		{Kind: "select", Text: "hunter2"},
		{Kind: "press", Key: "h"},
		{Kind: "press", Key: "é"},
	} {
		got := actionKinds[r.Kind].show(r)
		if got == nil || strings.Contains(got.Label, "h") && r.Kind == "press" || strings.Contains(got.Label, "hunter2") {
			t.Fatalf("%s shows %#v", r.Kind, got)
		}
	}
	if got := actionKinds["press"].show(ActRequest{Key: "Enter"}); got.Label != "Enter" {
		t.Fatalf("a named key is shown: %#v", got)
	}
	if actionKinds["scroll"].show(ActRequest{}) != nil {
		t.Fatal("scrolling has nothing to show")
	}
}

func TestScriptArgumentsStayData(t *testing.T) {
	js := actJS(ActRequest{Kind: "type", Ref: "e1", Text: "a\"); alert(1); //\u2028</script>"})
	if strings.Contains(js, `a"); alert(1)`) || strings.Contains(js, "\u2028") {
		t.Fatalf("argument escaped its string: %.200s", js)
	}
}

func TestActReportsWhatThePageRefused(t *testing.T) {
	m, surf := newTestManager(t)
	tab, _ := m.Open("p", "example.com", true)
	m.ApplyState(tab.ID, PageState{URL: tab.URL, Finished: true})
	surf.answer = func(body string) json.RawMessage {
		return json.RawMessage(`{"error":"That element is disabled."}`)
	}
	if _, err := m.Act(tab.ID, ActRequest{Kind: "click", Ref: "e1"}); err == nil || err.Error() != "That element is disabled." {
		t.Fatalf("err %v", err)
	}
	if _, err := m.Wait(tab.ID, WaitQuery{Selector: "::"}, 0); err == nil {
		t.Fatal("a selector that can never match is refused at once")
	}
}

func TestActReportsEffects(t *testing.T) {
	m, surf := newTestManager(t)
	tab, _ := m.Open("p", "example.com", true)
	m.ApplyState(tab.ID, PageState{URL: tab.URL, Title: "One", Finished: true})
	m.AddConsole(tab.ID, "error", "old", "")
	surf.answer = func(body string) json.RawMessage {
		if strings.Contains(body, "mousedown") {
			m.AddConsole(tab.ID, "error", "boom", "")
			// The link loads for a while; the action waits for it.
			m.ApplyState(tab.ID, PageState{URL: tab.URL, Title: "One", Loading: true})
			go m.ApplyState(tab.ID, PageState{URL: "https://example.com/two", Title: "Two", Finished: true})
		}
		return json.RawMessage(`{}`)
	}
	out, err := m.Act(tab.ID, ActRequest{Kind: "click", Selector: "a"})
	if err != nil {
		t.Fatal(err)
	}
	errs, _ := out["consoleErrors"].([]string)
	if out["url"] != "https://example.com/two" || out["title"] != "Two" || out["loading"] != nil || len(errs) != 1 || errs[0] != "boom" {
		t.Fatalf("effects %#v", out)
	}
}

func TestScreenshotPicksWhatToCapture(t *testing.T) {
	m, surf := newTestManager(t)
	tab, _ := m.Open("p", "example.com", true)
	_, _ = m.SetZoom(tab.ID, 1.5)
	surf.answer = func(string) json.RawMessage {
		return json.RawMessage(`{"target":{"x":0.25,"y":0.5,"w":0.125,"h":0.1},"width":800,"height":400,"scale":1}`)
	}
	if _, err := m.Screenshot(tab.ID, ScreenshotOptions{Ref: "e1", FullPage: true}); err != nil {
		t.Fatal(err)
	}
	if surf.whole != 0 || surf.clip == nil || *surf.clip != (Rect{X: 300, Y: 300, W: 150, H: 60}) {
		t.Fatalf("clip %#v whole %d", surf.clip, surf.whole)
	}
	if _, err := m.Screenshot(tab.ID, ScreenshotOptions{FullPage: true}); err != nil || surf.whole != 1 {
		t.Fatalf("whole page: %d %v", surf.whole, err)
	}
}

func TestSnapshotLimits(t *testing.T) {
	if js := snapshotJS(SnapshotOptions{}); !strings.Contains(js, `"maxNodes":500,"maxText":8000`) || !strings.Contains(js, `"maxChars":48000`) {
		t.Fatalf("defaults: %.200s", js)
	}
	if js := snapshotJS(SnapshotOptions{MaxNodes: 2000}); !strings.Contains(js, `"maxNodes":2000`) || !strings.Contains(js, `"maxChars":0`) {
		t.Fatalf("what was asked for is what is listed: %.200s", js)
	}
}
