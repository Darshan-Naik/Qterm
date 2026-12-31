package browser

import (
	"math"
	"sync"
	"time"
)

// What the user sees of an agent at work in a tab: that it is there, where
// its cursor is, and what it does with it. The app draws it over the page,
// never into it: the page can't tell, and the agent's screenshots leave it
// out.

const (
	// An agent that has gone on to something else for this long isn't
	// "working here" any more, though its turn goes on.
	presenceIdle = 30 * time.Second

	// How long the cursor takes: longer for further, so it reads as one hand
	// moving, but never long enough to hold the agent up.
	glideMin   = 180 * time.Millisecond
	glideMax   = 450 * time.Millisecond
	glidePerPx = 400 * time.Microsecond
)

// ActionKind is what the agent's cursor is seen doing.
type ActionKind string

const (
	ActionClick ActionKind = "click"
	ActionType  ActionKind = "type"
	ActionKey   ActionKind = "key"
)

// AgentAction is one thing the agent did where its cursor is.
type AgentAction struct {
	Kind ActionKind `json:"kind"`
	// Label never says what was typed: that may be a password.
	Label string `json:"label,omitempty"`
}

// AgentView is an agent at work in a tab, as it is drawn. Positions are
// shares of the visible page (0 to 1), which hold however it is zoomed.
type AgentView struct {
	Color   string       `json:"color,omitempty"`
	Still   bool         `json:"still,omitempty"`
	Cursor  Point        `json:"cursor"`
	GlideMs int64        `json:"glideMs"`
	Target  *Rect        `json:"target,omitempty"`
	Action  *AgentAction `json:"action,omitempty"`
	// Step counts actions, so the same one twice is seen twice.
	Step int `json:"step"`
}

// Point is a place on the page.
type Point struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
}

// Visitor is the agent using a tab.
type Visitor struct {
	// Agent is its session.
	Agent string
	Color string
	// Still is set when the user turned motion down.
	Still bool
}

// Located is where an element is, in shares of the visible page.
type Located struct {
	Target Rect `json:"target"`
	// Width and Height are the visible page's, in CSS pixels.
	Width    float64 `json:"width"`
	Height   float64 `json:"height"`
	Scale    float64 `json:"scale"`
	Visible  bool    `json:"visible"`
	Disabled bool    `json:"disabled"`
}

func (l Located) centre() Point {
	return Point{X: share(l.Target.X + l.Target.W/2), Y: share(l.Target.Y + l.Target.H/2)}
}

// clip is the element as a rectangle of the page's view, which is what a
// picture is cut from: a zoomed page's own pixels aren't the view's. It is
// nil for an element without a size.
func (l Located) clip(zoom float64) *Rect {
	if zoom <= 0 {
		zoom = 1
	}
	if l.Scale > 0 {
		zoom *= l.Scale
	}
	w, h := l.Width*zoom, l.Height*zoom
	r := Rect{X: math.Max(0, l.Target.X*w), Y: math.Max(0, l.Target.Y*h), W: l.Target.W * w, H: l.Target.H * h}
	if r.W < 1 || r.H < 1 {
		return nil
	}
	return &r
}

func share(v float64) float64 { return math.Min(1, math.Max(0, v)) }

type visit struct {
	view   AgentView
	agent  string
	lastAt time.Time
	timer  *time.Timer
}

// presence keeps the agents seen at work, one per tab. draw is called in
// order, with nil when the agent has gone.
type presence struct {
	mu   sync.Mutex
	tabs map[string]*visit
	idle time.Duration
	draw func(tabID string, view *AgentView)
}

func newPresence(idle time.Duration, draw func(string, *AgentView)) *presence {
	return &presence{tabs: map[string]*visit{}, idle: idle, draw: draw}
}

// touch notes that an agent used the tab, in whatever way.
func (p *presence) touch(tabID string, by Visitor) {
	p.mu.Lock()
	defer p.mu.Unlock()
	v := p.tabs[tabID]
	if v == nil {
		v = &visit{view: AgentView{Cursor: Point{X: 0.5, Y: 0.5}}}
		v.timer = time.AfterFunc(p.idle, func() { p.expire(tabID, v) })
		p.tabs[tabID] = v
	} else if v.agent == by.Agent && v.view.Color == by.Color && v.view.Still == by.Still {
		p.keep(v)
		return
	}
	v.agent = by.Agent
	v.view.Color, v.view.Still = by.Color, by.Still
	p.show(tabID, v)
}

// pointAt moves the cursor onto an element and returns how long to wait for
// it to arrive: nothing when nobody would see it.
func (p *presence) pointAt(tabID string, at Located) time.Duration {
	p.mu.Lock()
	defer p.mu.Unlock()
	v := p.tabs[tabID]
	if v == nil {
		return 0
	}
	from, to := v.view.Cursor, at.centre()
	glide := glideFor(math.Hypot((to.X-from.X)*at.Width, (to.Y-from.Y)*at.Height))
	target := at.Target
	v.view.Cursor, v.view.GlideMs, v.view.Target, v.view.Action = to, glide.Milliseconds(), &target, nil
	p.show(tabID, v)
	if !at.Visible || v.view.Still {
		return 0
	}
	return glide
}

// act shows what the agent does where its cursor is.
func (p *presence) act(tabID string, action AgentAction) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if v := p.tabs[tabID]; v != nil {
		v.view.Action, v.view.GlideMs = &action, 0
		v.view.Step++
		p.show(tabID, v)
	}
}

// left takes an agent away from every tab it was in: its turn ended.
func (p *presence) left(agent string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	for tabID, v := range p.tabs {
		if v.agent == agent {
			p.drop(tabID, v)
		}
	}
}

// gone forgets a closed tab.
func (p *presence) gone(tabID string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if v := p.tabs[tabID]; v != nil {
		p.drop(tabID, v)
	}
}

func (p *presence) expire(tabID string, v *visit) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.tabs[tabID] != v {
		return
	}
	// Used again while this was on its way: that use has its own timer.
	if time.Since(v.lastAt) < p.idle {
		return
	}
	p.drop(tabID, v)
}

func (p *presence) keep(v *visit) {
	v.lastAt = time.Now()
	v.timer.Reset(p.idle)
}

func (p *presence) show(tabID string, v *visit) {
	p.keep(v)
	view := v.view
	p.draw(tabID, &view)
}

func (p *presence) drop(tabID string, v *visit) {
	v.timer.Stop()
	delete(p.tabs, tabID)
	p.draw(tabID, nil)
}

func glideFor(px float64) time.Duration {
	if px < 1 {
		return 0
	}
	return min(glideMax, glideMin+time.Duration(px*float64(glidePerPx)))
}

// AgentUsing shows the user that an agent is in a tab, and keeps the page awake
// for it.
func (m *Manager) AgentUsing(tabID string, by Visitor) {
	m.presence.touch(tabID, by)
	m.holds.touch(tabID, by.Agent)
}

// AgentLeft takes an agent away from the tabs it was seen in.
func (m *Manager) AgentLeft(agent string) { m.presence.left(agent) }

func (m *Manager) drawAgent(tabID string, view *AgentView) {
	if view != nil {
		if _, err := m.ensurePage(tabID); err != nil {
			return
		}
	}
	m.mu.Lock()
	surface, news, created := m.surface, m.agentNews, m.created[tabID]
	if t := m.tabs[tabID]; t == nil || t.Agent == (view != nil) {
		news = nil
	} else {
		t.Agent = view != nil
	}
	m.mu.Unlock()
	if surface != nil && (view != nil || created) {
		surface.ShowAgent(tabID, view)
	}
	if news != nil {
		news(tabID)
	}
}

// OnAgent has fn told as an agent comes to a tab or leaves it. fn must not
// block. Call it before any agent uses a tab.
func (m *Manager) OnAgent(fn func(tabID string)) { m.agentNews = fn }
