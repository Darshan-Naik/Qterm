package browser

import (
	"encoding/json"
	"testing"
	"time"
)

type drawn struct {
	tab  string
	view *AgentView
}

func watchPresence(idle time.Duration) (*presence, chan drawn) {
	ch := make(chan drawn, 32)
	return newPresence(idle, func(tab string, v *AgentView) { ch <- drawn{tab, v} }), ch
}

func at(x, y, w, h float64) Located {
	return Located{Target: Rect{X: x, Y: y, W: w, H: h}, Width: 1000, Height: 500, Visible: true}
}

func TestPresenceShowsAnAgentOnce(t *testing.T) {
	p, ch := watchPresence(time.Minute)
	by := Visitor{Agent: "s1", Color: "#8b5cf6"}
	p.touch("t1", by)
	p.touch("t1", by)
	if got := <-ch; got.view == nil || got.view.Color != "#8b5cf6" || got.view.Cursor != (Point{0.5, 0.5}) {
		t.Fatalf("first look %#v", got.view)
	}
	if len(ch) != 0 {
		t.Fatal("using the tab again changes nothing to see")
	}
	p.touch("t1", Visitor{Agent: "s2", Color: "#22c55e"})
	if got := <-ch; got.view.Color != "#22c55e" {
		t.Fatalf("another agent takes over: %#v", got.view)
	}
	p.left("s1")
	if len(ch) != 0 {
		t.Fatal("the first agent's turn ending is not the second's")
	}
	p.left("s2")
	if got := <-ch; got.view != nil {
		t.Fatal("gone with its turn")
	}
}

func TestPresenceCursor(t *testing.T) {
	cases := []struct {
		name  string
		still bool
		at    Located
		want  time.Duration
		glide int64
	}{
		{"near", false, at(0.55, 0.45, 0.1, 0.1), 220 * time.Millisecond, 220},
		{"far is capped", false, at(0, 0, 0, 0), 404 * time.Millisecond, 403},
		{"already there", false, at(0.45, 0.45, 0.1, 0.1), 0, 0},
		{"motion turned down", true, at(0.55, 0.45, 0.1, 0.1), 0, 220},
		{"nobody looking", false, func() Located { l := at(0.55, 0.45, 0.1, 0.1); l.Visible = false; return l }(), 0, 220},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			p, ch := watchPresence(time.Minute)
			p.touch("t", Visitor{Agent: "s", Still: c.still})
			<-ch
			got := p.pointAt("t", c.at)
			if d := got - c.want; d < -2*time.Millisecond || d > 2*time.Millisecond {
				t.Fatalf("wait %v, want %v", got, c.want)
			}
			v := (<-ch).view
			if d := v.GlideMs - c.glide; d < -1 || d > 1 || v.Target == nil || *v.Target != c.at.Target {
				t.Fatalf("view %#v", v)
			}
		})
	}
	if glideFor(5000) != glideMax {
		t.Fatal("a long way is still quick")
	}
}

func TestPresenceActions(t *testing.T) {
	p, ch := watchPresence(time.Minute)
	p.act("t", AgentAction{Kind: ActionClick})
	if p.pointAt("t", at(0, 0, 1, 1)) != 0 || len(ch) != 0 {
		t.Fatal("nothing to show in a tab no agent is in")
	}
	p.touch("t", Visitor{Agent: "s"})
	p.act("t", AgentAction{Kind: ActionClick})
	p.act("t", AgentAction{Kind: ActionClick})
	<-ch
	if a, b := (<-ch).view, (<-ch).view; a.Step != 1 || b.Step != 2 || b.Action.Kind != ActionClick {
		t.Fatalf("the same click twice is two steps: %#v %#v", a, b)
	}
	p.pointAt("t", at(0.2, 0.2, 0.1, 0.1))
	if v := (<-ch).view; v.Action != nil || v.Step != 2 {
		t.Fatalf("moving on ends the last action: %#v", v)
	}
	p.gone("t")
	if got := <-ch; got.view != nil {
		t.Fatal("a closed tab has nobody in it")
	}
}

func TestPresenceGoesWhenIdle(t *testing.T) {
	p, ch := watchPresence(40 * time.Millisecond)
	p.touch("t", Visitor{Agent: "s"})
	<-ch
	time.Sleep(25 * time.Millisecond)
	p.touch("t", Visitor{Agent: "s"})
	time.Sleep(25 * time.Millisecond)
	if len(ch) != 0 {
		t.Fatal("still using it")
	}
	select {
	case got := <-ch:
		if got.view != nil {
			t.Fatalf("got %#v", got.view)
		}
	case <-time.After(time.Second):
		t.Fatal("an agent that moved on should go")
	}
}

func TestManagerDrawsAgentsOverTheirTab(t *testing.T) {
	m, surf := newTestManager(t)
	tab, _ := m.Open("p", "example.com", true)
	m.ApplyState(tab.ID, PageState{URL: tab.URL, Finished: true})
	surf.answer = func(string) json.RawMessage {
		return json.RawMessage(`{"target":{"x":0.1,"y":0.1,"w":0.1,"h":0.1},"width":100,"height":100,"scale":1}`)
	}
	m.AgentUsing(tab.ID, Visitor{Agent: "s"})
	if _, err := m.Act(tab.ID, ActRequest{Kind: "type", Ref: "e1", Text: "hunter2"}); err != nil {
		t.Fatal(err)
	}
	_ = m.Close(tab.ID)
	surf.mu.Lock()
	defer surf.mu.Unlock()
	if n := len(surf.views); n != 4 || surf.views[2].Action == nil || surf.views[2].Action.Label != "Typing" || surf.views[3] != nil {
		t.Fatalf("views %#v", surf.views)
	}
}
