package activity

import (
	"context"
	"sync"
	"testing"
	"time"
)

type clock struct{ at time.Time }

func (c *clock) now() time.Time { return c.at }

func terminal(t *testing.T) (*Tracker, *clock) {
	t.Helper()
	c := &clock{at: time.Unix(1_700_000_000, 0)}
	tr := New(Sources{TerminalUp: func(string) bool { return true }})
	tr.now = c.now
	return tr, c
}

func TestTerminalEvents(t *testing.T) {
	tasks := func(total, agents int) *Tasks { return &Tasks{Total: total, Agents: agents, Shells: total - agents} }
	cases := []struct {
		name string
		evs  []Event
		want State
	}{
		{"opened", []Event{{Kind: SessionStart}}, State{Status: StatusIdle}},
		{"a turn", []Event{{Kind: Prompt, Doing: StatusThinking}}, State{Status: StatusThinking, Working: true}},
		{"a tool", []Event{{Kind: Prompt}, {Kind: ToolStart, Tool: "Grep", ToolID: "1", Doing: StatusSearching}},
			State{Status: StatusSearching, Working: true, Tool: "Grep"}},
		{"a sibling still running shows when the newest ends", []Event{
			{Kind: Prompt},
			{Kind: ToolStart, Tool: "Bash", ToolID: "1", Doing: StatusRunning},
			{Kind: ToolStart, Tool: "Read", ToolID: "2", Doing: StatusSearching},
			{Kind: ToolEnd, ToolID: "2"},
		}, State{Status: StatusRunning, Working: true, Tool: "Bash"}},
		{"an end that beat its start leaves nothing behind", []Event{
			{Kind: Prompt}, {Kind: ToolEnd, ToolID: "1"}, {Kind: ToolStart, Tool: "Read", ToolID: "1"},
		}, State{Status: StatusThinking, Working: true}},
		{"a question", []Event{{Kind: Prompt}, {Kind: Blocked, Notice: "Run it?"}},
			State{Status: StatusActionRequired, Blocked: true, Notice: "Run it?"}},
		{"another tool starting does not answer a question", []Event{
			{Kind: Prompt}, {Kind: Blocked}, {Kind: ToolStart, Tool: "Read", ToolID: "2"},
		}, State{Status: StatusActionRequired, Blocked: true, Tool: "Read"}},
		{"a tool finishing does, and the turn goes on", []Event{
			{Kind: Prompt}, {Kind: ToolStart, ToolID: "1"}, {Kind: Blocked}, {Kind: ToolEnd, ToolID: "1"},
		}, State{Status: StatusThinking, Working: true}},
		{"why it stopped is what it says", []Event{{Kind: Prompt}, {Kind: Blocked, Ask: AskLink}},
			State{Status: StatusActionRequired, Blocked: true, Ask: AskLink, Notice: "The agent is waiting on a browser step."}},
		{"a second notice about a question adds nothing", []Event{
			{Kind: Prompt}, {Kind: Blocked, Ask: AskQuestion}, {Kind: Blocked, Ask: AskApproval},
		}, State{Status: StatusActionRequired, Blocked: true, Ask: AskQuestion, Notice: "The agent is waiting for your answer."}},
		{"a batch over ends every call", []Event{
			{Kind: Prompt}, {Kind: ToolStart, Tool: "Read", ToolID: "1"}, {Kind: ToolStart, Tool: "Bash", ToolID: "2"}, {Kind: ToolsEnd},
		}, State{Status: StatusThinking, Working: true}},
		{"a call reported late does not restart a stopped turn", []Event{
			{Kind: Prompt}, {Kind: Interrupted}, {Kind: ToolStart, Tool: "Read", ToolID: "1"},
		}, State{Status: StatusIdle}},
		{"a turn ends", []Event{{Kind: Prompt}, {Kind: TurnEnd}}, State{Status: StatusTaskComplete, Unread: true}},
		{"a quiet turn ends", []Event{{Kind: Prompt}, {Kind: TurnEnd, Quiet: true}}, State{Status: StatusIdle}},
		{"a turn ends with agents out", []Event{
			{Kind: Prompt}, {Kind: AgentStart, AgentID: "a"}, {Kind: TurnEnd},
		}, State{Status: StatusBackground, Agents: 1}},
		{"the last agent ends the turn for real", []Event{
			{Kind: Prompt}, {Kind: AgentStart, AgentID: "a"}, {Kind: TurnEnd}, {Kind: AgentEnd, AgentID: "a"},
		}, State{Status: StatusTaskComplete, Unread: true}},
		{"an agent the CLI ran for itself is not counted", []Event{
			{Kind: Prompt}, {Kind: AgentStart, AgentID: "a"}, {Kind: AgentEnd, AgentID: "other"}, {Kind: TurnEnd},
		}, State{Status: StatusBackground, Agents: 1}},
		{"a helper's own tool does not start a turn", []Event{
			{Kind: Prompt}, {Kind: AgentStart, AgentID: "a"}, {Kind: TurnEnd},
			{Kind: ToolStart, Tool: "Read", ToolID: "9", AgentID: "a"},
		}, State{Status: StatusBackground, Agents: 1}},
		{"an agent the user stopped goes by the count", []Event{
			{Kind: Prompt}, {Kind: AgentStart, AgentID: "a"}, {Kind: AgentStart, AgentID: "b"},
			{Kind: TurnEnd, Tasks: tasks(1, 1)},
		}, State{Status: StatusBackground, Agents: 1}},
		{"a command this turn started holds the end back", []Event{
			{Kind: Prompt}, {Kind: ToolStart, ToolID: "1", BackgroundShell: true}, {Kind: ToolEnd, ToolID: "1"},
			{Kind: TurnEnd, Tasks: tasks(1, 0)},
		}, State{Status: StatusBackground, Commands: 1}},
		{"without a count it is assumed to run", []Event{
			{Kind: Prompt}, {Kind: ToolStart, ToolID: "1", BackgroundShell: true}, {Kind: TurnEnd},
		}, State{Status: StatusBackground, Commands: 1}},
		{"a later turn ends as usual with it still running", []Event{
			{Kind: Prompt}, {Kind: ToolStart, ToolID: "1", BackgroundShell: true}, {Kind: TurnEnd, Tasks: tasks(1, 0)},
			{Kind: Prompt}, {Kind: TurnEnd, Tasks: tasks(1, 0)},
		}, State{Status: StatusTaskComplete, Unread: true, Commands: 1}},
		{"and it clears once it ends", []Event{
			{Kind: Prompt}, {Kind: ToolStart, ToolID: "1", BackgroundShell: true}, {Kind: TurnEnd, Tasks: tasks(1, 0)},
			{Kind: Prompt}, {Kind: TurnEnd, Tasks: tasks(0, 0)},
		}, State{Status: StatusTaskComplete, Unread: true}},
		{"a stopped turn takes its agents with it", []Event{
			{Kind: Prompt}, {Kind: AgentStart, AgentID: "a"}, {Kind: Interrupted},
		}, State{Status: StatusIdle}},
		{"a stopped turn leaves its command", []Event{
			{Kind: Prompt}, {Kind: ToolStart, ToolID: "1", BackgroundShell: true}, {Kind: Interrupted},
		}, State{Status: StatusBackground, Commands: 1}},
		{"a reminder says nothing over a question", []Event{
			{Kind: Prompt}, {Kind: Blocked}, {Kind: TurnReminder},
		}, State{Status: StatusActionRequired, Blocked: true}},
		{"a failed turn", []Event{{Kind: Prompt}, {Kind: AgentStart, AgentID: "a"}, {Kind: TurnFailed}},
			State{Status: StatusTaskComplete, Unread: true, Failed: true}},
		{"a compaction between turns ends itself", []Event{
			{Kind: SessionStart}, {Kind: CompactStart}, {Kind: SessionStart}, {Kind: CompactEnd},
		}, State{Status: StatusIdle}},
		{"a compaction mid-turn does not end the turn", []Event{
			{Kind: Prompt}, {Kind: CompactStart}, {Kind: CompactEnd},
		}, State{Status: StatusThinking, Working: true}},
		{"compacting", []Event{{Kind: Prompt}, {Kind: CompactStart}},
			State{Status: StatusCompacting, Working: true, Compacting: true}},
		{"the agent left", []Event{
			{Kind: Prompt}, {Kind: AgentStart, AgentID: "a"}, {Kind: Blocked}, {Kind: SessionEnd},
		}, State{Status: StatusNone}},
		{"a new agent has nothing running", []Event{
			{Kind: Prompt}, {Kind: AgentStart, AgentID: "a"}, {Kind: TurnEnd}, {Kind: SessionStart},
		}, State{Status: StatusIdle}},
		{"asked for attention", []Event{{Kind: Attention, Notice: "Build done"}},
			State{Status: StatusActionRequired, Flagged: true, Notice: "Build done"}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			tr, _ := terminal(t)
			for _, ev := range tc.evs {
				tr.Apply("s", ev)
			}
			got := tr.State("s")
			if got.AgentUp != (tc.want.Status != StatusNone && !tc.want.Flagged) {
				t.Fatalf("agentUp = %v: %+v", got.AgentUp, got)
			}
			got.SessionID, got.Alive, got.AgentUp, got.Since, got.LastEventAt = "", false, false, 0, 0
			if got != tc.want {
				t.Fatalf("got  %+v\nwant %+v", got, tc.want)
			}
		})
	}
}

func TestAgentThatOutlivesAnInterruptCountsAgain(t *testing.T) {
	tr, c := terminal(t)
	tr.Apply("s", Event{Kind: Prompt})
	tr.Apply("s", Event{Kind: AgentStart, AgentID: "a"})
	tr.Apply("s", Event{Kind: Interrupted})
	tr.Apply("s", Event{Kind: ToolStart, ToolID: "1", AgentID: "a"})
	if s := tr.State("s"); s.Agents != 0 {
		t.Fatalf("a call already on its way counted: %+v", s)
	}
	c.at = c.at.Add(5 * time.Second)
	tr.Apply("s", Event{Kind: ToolStart, ToolID: "2", AgentID: "a"})
	if s := tr.State("s"); s.Agents != 1 || s.Working {
		t.Fatalf("got %+v", s)
	}
}

func TestAgentThatCarriesOnPastAnEscapeWorksAgain(t *testing.T) {
	tr, c := terminal(t)
	tr.Apply("s", Event{Kind: Prompt})
	tr.Apply("s", Event{Kind: ToolStart, ToolID: "1"})
	tr.Apply("s", Event{Kind: Interrupted})
	c.at = c.at.Add(5 * time.Second)
	tr.Apply("s", Event{Kind: ToolEnd, ToolID: "1"})
	if s := tr.State("s"); !s.Working {
		t.Fatalf("got %+v", s)
	}
}

func TestSeenAndTyped(t *testing.T) {
	tr, _ := terminal(t)
	tr.Apply("s", Event{Kind: Prompt})
	tr.Apply("s", Event{Kind: TurnEnd})
	tr.Seen("s")
	if s := tr.State("s"); s.Status != StatusIdle {
		t.Fatalf("seen: %+v", s)
	}
	tr.Apply("s", Event{Kind: Prompt})
	tr.Apply("s", Event{Kind: Blocked})
	tr.Seen("s")
	if s := tr.State("s"); !s.Blocked {
		t.Fatalf("looking answered the question: %+v", s)
	}
	tr.Typed("s")
	if s := tr.State("s"); s.Blocked || !s.Working {
		t.Fatalf("typed: %+v", s)
	}
}

func TestDeadTerminalIsNotWorking(t *testing.T) {
	up := true
	tr := New(Sources{TerminalUp: func(string) bool { return up }})
	tr.Apply("s", Event{Kind: Prompt})
	if !tr.AnyAtWork() {
		t.Fatal("should be at work")
	}
	up = false
	if s := tr.State("s"); s.Working || tr.AnyAtWork() || tr.Unfinished("s") {
		t.Fatalf("got %+v", s)
	}
}

func TestChatIsBelievedOverEvents(t *testing.T) {
	var c Chat
	tr := New(Sources{
		TerminalUp: func(string) bool { return true },
		Chat:       func(string) (Chat, bool) { return c, true },
	})
	c = Chat{Working: true, Tool: "Bash", Doing: StatusRunning}
	tr.Apply("s", Event{Kind: Prompt})
	if s := tr.State("s"); s.Status != StatusRunning || !s.Working {
		t.Fatalf("working: %+v", s)
	}
	c = Chat{Working: true, Approvals: 1}
	tr.Touch("s")
	if s := tr.State("s"); !s.Blocked || s.Working || !tr.Unfinished("s") || tr.AnyAtWork() {
		t.Fatalf("approval: %+v", s)
	}
	c = Chat{Agents: 1}
	tr.Apply("s", Event{Kind: TurnEnd})
	if s := tr.State("s"); s.Status != StatusBackground || !tr.AnyAtWork() {
		t.Fatalf("agent out: %+v", s)
	}
	c = Chat{}
	tr.Touch("s")
	if s := tr.State("s"); s.Status != StatusTaskComplete {
		t.Fatalf("agent back: %+v", s)
	}
	c = Chat{Working: true}
	tr.Apply("s", Event{Kind: Prompt})
	c = Chat{Working: true, Commands: 1}
	tr.Touch("s")
	c = Chat{Commands: 1}
	tr.Apply("s", Event{Kind: TurnEnd})
	if s := tr.State("s"); s.Status != StatusBackground || s.Commands != 1 {
		t.Fatalf("held on a command: %+v", s)
	}
	c = Chat{Queued: true}
	tr.Touch("s")
	if s := tr.State("s"); s.Status != StatusIdle || !tr.Unfinished("s") {
		t.Fatalf("command stopped, message queued: %+v", s)
	}
}

func TestSubscribeOrderAndReentry(t *testing.T) {
	tr, _ := terminal(t)
	var got []Status
	off := tr.Subscribe(func(c Change) {
		got = append(got, c.After.Status)
		if c.After.Status == StatusTaskComplete {
			tr.Seen(c.After.SessionID) // reporting from a listener queues behind this one
		}
	})
	tr.Apply("s", Event{Kind: Prompt})
	tr.Apply("s", Event{Kind: Prompt}) // changes nothing
	tr.Apply("s", Event{Kind: TurnEnd})
	off()
	tr.Apply("s", Event{Kind: Prompt})
	want := []Status{StatusThinking, StatusTaskComplete, StatusIdle}
	if len(got) != len(want) {
		t.Fatalf("got %v want %v", got, want)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("got %v want %v", got, want)
		}
	}
}

func TestForgetTellsListeners(t *testing.T) {
	tr, _ := terminal(t)
	tr.Apply("s", Event{Kind: Prompt})
	var last State
	tr.Subscribe(func(c Change) { last = c.After })
	tr.Forget("s")
	if last.Status != StatusNone || len(tr.Snapshot()) != 0 {
		t.Fatalf("got %+v", last)
	}
}

func TestSnapshotLatestFirst(t *testing.T) {
	tr, c := terminal(t)
	tr.Apply("a", Event{Kind: Prompt})
	c.at = c.at.Add(time.Minute)
	tr.Apply("b", Event{Kind: Prompt})
	c.at = c.at.Add(time.Minute)
	tr.Apply("a", Event{Kind: ToolStart, ToolID: "1"}) // same bucket: it doesn't move
	list := tr.Snapshot()
	if len(list) != 2 || list[0].SessionID != "b" {
		t.Fatalf("got %+v", list)
	}
}

func TestWait(t *testing.T) {
	tr, _ := terminal(t)
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	var wg sync.WaitGroup
	wg.Add(1)
	go func() {
		defer wg.Done()
		if s, ok := tr.Wait(ctx, "s", func(s State) bool { return s.LastEventAt > 0 }); !ok {
			t.Errorf("first event: %+v", s)
		}
		if s, ok := tr.Wait(ctx, "s", func(s State) bool { return s.Unread }); !ok {
			t.Errorf("turn end: %+v", s)
		}
	}()
	tr.Apply("s", Event{Kind: Prompt})
	tr.Apply("s", Event{Kind: TurnEnd})
	wg.Wait()
	short, stop := context.WithTimeout(context.Background(), 10*time.Millisecond)
	defer stop()
	if _, ok := tr.Wait(short, "s", func(s State) bool { return s.Blocked }); ok {
		t.Fatal("waited for something that never came")
	}
}

func TestNilTracker(t *testing.T) {
	var tr *Tracker
	tr.Apply("s", Event{Kind: Prompt})
	tr.Touch("s")
	tr.Seen("s")
	tr.Forget("s")
	tr.Close()
	if tr.AnyAtWork() || tr.Unfinished("s") || tr.State("s").Working || len(tr.Snapshot()) != 0 {
		t.Fatal("a nil tracker knows something")
	}
}

func TestIsWork(t *testing.T) {
	for _, k := range []Kind{SessionStart, SessionEnd, TurnReminder, Attention} {
		if (Event{Kind: k}).IsWork() {
			t.Errorf("%s counted as the conversation moving", k)
		}
	}
	for _, k := range []Kind{Prompt, ToolStart, Blocked, TurnEnd, Interrupted} {
		if !(Event{Kind: k}).IsWork() {
			t.Errorf("%s not counted as the conversation moving", k)
		}
	}
}

func TestAChatTurnEndsOnceWithHowItEnded(t *testing.T) {
	c := Chat{Working: true}
	tr := New(Sources{Chat: func(string) (Chat, bool) { return c, true }, TerminalUp: func(string) bool { return true }})
	tr.Apply("s", Event{Kind: Prompt})
	var got []Status
	tr.Subscribe(func(c Change) { got = append(got, c.After.Status) })
	// The engine says it stopped working a moment before it says why.
	c = Chat{}
	tr.Touch("s")
	tr.Apply("s", Event{Kind: TurnEnd})
	if len(got) != 1 || got[0] != StatusTaskComplete {
		t.Fatalf("got %v", got)
	}
}
