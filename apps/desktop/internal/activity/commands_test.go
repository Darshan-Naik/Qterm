package activity

import (
	"errors"
	"testing"
	"time"

	"qterm/internal/procs"
)

func TestCommandWatch(t *testing.T) {
	began := time.Now()
	shell := procs.Proc{PID: 1, Comm: "/bin/zsh", Started: began.Add(-time.Hour)}
	agent := procs.Proc{PID: 2, PPID: 1, Comm: "claude", Started: began.Add(-time.Hour)}
	server := procs.Proc{PID: 3, PPID: 2, Comm: "/bin/sh", Started: began.Add(-time.Hour)}
	command := procs.Proc{PID: 4, PPID: 2, Comm: "/bin/zsh", Started: began}
	cases := []struct {
		name  string
		procs []procs.Proc
		err   error
		tasks *Tasks
		root  int
		gone  bool
	}{
		{"still running", []procs.Proc{shell, agent, server, command}, nil, nil, 1, false},
		{"stopped, with only a tool server's wrapper left", []procs.Proc{shell, agent, server}, nil, nil, 1, true},
		{"a listing that failed", nil, errors.New("no"), nil, 1, false},
		{"a listing without the terminal", []procs.Proc{agent}, nil, nil, 1, false},
		{"work with no process to look for", []procs.Proc{shell, agent}, nil, &Tasks{Total: 1}, 1, false},
		{"a restarted terminal", []procs.Proc{shell, agent}, nil, nil, 9, false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			root := 1
			tr := New(Sources{
				TerminalUp: func(string) bool { return true },
				Processes: Processes{
					List: func() ([]procs.Proc, error) { return tc.procs, tc.err },
					Root: func(string) (int, bool) { return root, true },
				},
			})
			defer tr.Close()
			tr.Apply("s", Event{Kind: Prompt, At: began})
			tr.Apply("s", Event{Kind: ToolStart, ToolID: "1", BackgroundShell: true, At: began})
			tr.Apply("s", Event{Kind: TurnEnd, Tasks: tc.tasks, At: began})
			if !tr.AnyAtWork() {
				t.Fatal("the command should count")
			}
			root = tc.root
			tr.watch.check()
			if gone := !tr.AnyAtWork(); gone != tc.gone {
				t.Fatalf("gone = %v, want %v: %+v", gone, tc.gone, tr.State("s"))
			}
			if tc.gone && tr.State("s").Unread {
				t.Fatal("a command the user stopped is not news")
			}
		})
	}
}

func TestCommandWatchOnlyRunsWhileWaiting(t *testing.T) {
	tr := New(Sources{
		TerminalUp: func(string) bool { return true },
		Processes: Processes{
			List: func() ([]procs.Proc, error) { return []procs.Proc{{PID: 1, Comm: "zsh"}}, nil },
			Root: func(string) (int, bool) { return 1, true },
		},
	})
	defer tr.Close()
	tr.Apply("s", Event{Kind: Prompt})
	tr.Apply("s", Event{Kind: TurnEnd})
	if tr.watch.timer != nil {
		t.Fatal("nothing is left running, yet it is looking")
	}
	tr.Apply("s", Event{Kind: ToolStart, ToolID: "1", BackgroundShell: true})
	tr.Apply("s", Event{Kind: TurnEnd})
	if tr.watch.timer == nil {
		t.Fatal("a command is left running and nothing looks")
	}
	tr.watch.timer.Stop()
	tr.watch.check()
	if tr.watch.timer != nil {
		t.Fatal("still looking after it ended")
	}
}
