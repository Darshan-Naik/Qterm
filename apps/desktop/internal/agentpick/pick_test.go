package agentpick

import (
	"strings"
	"testing"
	"time"

	"qterm/internal/chat"
)

var agents = []Agent{
	{ID: "one", Name: "Agent One", Installed: true, Models: []chat.ModelInfo{
		{ID: "", Label: "Default"},
		{ID: "one-big-5.6", Label: "Big 5.6", Efforts: []string{"low", "high"}},
		{ID: "one-small", Label: "Small"},
	}},
	{ID: "two", Name: "Two", Installed: true, Guessed: true, Models: []chat.ModelInfo{{ID: "two-a", Label: "A"}}},
	{ID: "three", Name: "Three"},
}

func TestResolve(t *testing.T) {
	own := Pick{AdapterID: "one", Model: "one-big-5.6", Effort: "high"}
	for name, c := range map[string]struct {
		asked Pick
		want  Pick
		err   string
	}{
		"nothing named: as the one asking":    {Pick{}, own, ""},
		"another agent drops model and all":   {Pick{AdapterID: "two"}, Pick{AdapterID: "two"}, ""},
		"by its name":                         {Pick{AdapterID: "agent one", Model: "small"}, Pick{AdapterID: "one", Model: "one-small"}, ""},
		"another model drops the effort":      {Pick{Model: "small"}, Pick{AdapterID: "one", Model: "one-small"}, ""},
		"a model never listed, not yet known": {Pick{AdapterID: "two", Model: "two-z"}, Pick{AdapterID: "two", Model: "two-z"}, ""},
		"no such model":                       {Pick{Model: "huge"}, Pick{}, "It offers: one-big-5.6, one-small."},
		"no such agent":                       {Pick{AdapterID: "nine"}, Pick{}, "You can pick: one, two."},
		"not installed":                       {Pick{AdapterID: "three"}, Pick{}, "isn't installed"},
		"no such effort":                      {Pick{Effort: "max"}, Pick{}, "can be: low, high"},
		"no effort at all":                    {Pick{Model: "small", Effort: "low"}, Pick{}, "no effort setting"},
	} {
		got, err := Resolve(c.asked, own, agents)
		if c.err != "" {
			if err == nil || !strings.Contains(err.Error(), c.err) {
				t.Errorf("%s: err %v", name, err)
			}
			continue
		}
		if err != nil || got != c.want {
			t.Errorf("%s: %+v, %v", name, got, err)
		}
	}
}

func TestHealth(t *testing.T) {
	h := NewHealth()
	now := time.UnixMilli(1_900_000_000_000)
	h.now = func() time.Time { return now }
	h.Failed("one", chat.Failure{Kind: chat.FailureOther})
	if p := h.Problem(agents[0]); p != "" {
		t.Fatalf("a passing error says nothing of the agent: %q", p)
	}
	h.Failed("one", chat.Failure{Kind: chat.FailureLimit, ResetsAt: now.Add(time.Hour).UnixMilli()})
	if p := h.Problem(agents[0]); !strings.HasPrefix(p, "usage limit reached; resets") {
		t.Fatalf("problem %q", p)
	}
	opts := Options(agents, h)
	if len(opts) != 2 || opts[0].Agent != "two" || opts[1].Ready || len(opts[1].Models) != 2 {
		t.Fatalf("usable first, installed only: %+v", opts)
	}
	now = now.Add(61 * time.Minute)
	if p := h.Problem(agents[0]); p != "" {
		t.Fatalf("it has reset: %q", p)
	}
	h.Failed("one", chat.Failure{Kind: chat.FailureLimit})
	now = now.Add(59 * time.Minute)
	if h.Problem(agents[0]) == "" {
		t.Fatal("believed for an hour")
	}
	h.Works("one")
	if h.Problem(agents[0]) != "" {
		t.Fatal("a turn went through")
	}
	h.Failed("one", chat.Failure{Kind: chat.FailureSignIn})
	h.SetupChanged()
	if h.Problem(agents[0]) != "" {
		t.Fatal("signed in since, as far as is known")
	}
	out := Agent{ID: "four", Installed: true, SignedOut: true}
	if h.Problem(out) == "" {
		t.Fatal("its CLI says so")
	}
	h.Works("four")
	if h.Problem(out) != "" {
		t.Fatal("seen to work")
	}
}

func TestNoMoreThan(t *testing.T) {
	for _, c := range [][3]string{
		{chat.ModeFullAccess, chat.ModeAsk, chat.ModeAsk},
		{chat.ModeAsk, chat.ModeFullAccess, chat.ModeAsk},
		{chat.ModeAuto, chat.ModePlan, chat.ModePlan},
		{chat.ModeAuto, "", chat.ModeAsk},
	} {
		if got := NoMoreThan(c[0], c[1]); got != c[2] {
			t.Errorf("%s under %s: %s", c[0], c[1], got)
		}
	}
	if ActsAlone(chat.ModeAcceptEdits) || !ActsAlone(chat.ModeAuto) {
		t.Error("auto and up act alone")
	}
}
