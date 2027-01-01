package sharedmcp

import (
	"bufio"
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"qterm/internal/config"
)

// Command is what the app's binary is started with to be a shared server.
const Command = "mcp-run"

// EnvDataDir says where the servers are kept. It is all an agent is given of
// one besides its id.
const EnvDataDir = "QTERM_DATA_DIR"

type runOptions struct {
	dir     string
	stderr  io.Writer
	signals <-chan os.Signal
	// signInNeeded hears that the server wants a sign-in there isn't.
	signInNeeded func()
}

// RunCommand is the process an agent starts: it is the server with the id in
// args to whoever is on its stdin and stdout. It returns the exit code.
func RunCommand(args []string) int {
	dataDir := strings.TrimSpace(os.Getenv(EnvDataDir))
	if dataDir == "" {
		dir, err := config.DataDir()
		if err != nil {
			fmt.Fprintln(os.Stderr, "qterm:", err)
			return 1
		}
		dataDir = dir
	}
	if len(args) != 1 {
		fmt.Fprintln(os.Stderr, "usage: qterm", Command, "<server id>")
		return 2
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	signals := make(chan os.Signal, 4)
	signal.Notify(signals, syscall.SIGTERM, syscall.SIGINT, syscall.SIGHUP)
	go whenLeft(ctx, cancel)
	dir, err := os.Getwd()
	if err != nil {
		dir = homeDir()
	}
	code, err := Open(dataDir).run(ctx, args[0], os.Stdin, os.Stdout, runOptions{
		dir: dir, stderr: os.Stderr, signals: signals, signInNeeded: func() {},
	})
	if err != nil {
		fmt.Fprintln(os.Stderr, "qterm:", err)
	}
	return code
}

// whenLeft ends this process when the agent that started it is gone without a
// word, its end of the pipe perhaps still held open by something else of its.
func whenLeft(ctx context.Context, end func()) {
	parent := os.Getppid()
	for ctx.Err() == nil {
		if os.Getppid() != parent {
			end()
			return
		}
		select {
		case <-ctx.Done():
		case <-time.After(2 * time.Second):
		}
	}
}

func (s *Store) run(ctx context.Context, id string, in io.Reader, out io.Writer, opts runOptions) (int, error) {
	server, err := s.Get(id)
	if err != nil {
		turnAway(ctx, in, out, err)
		return 1, err
	}
	if server.Config.Remote() {
		ctx, cancel := context.WithCancel(ctx)
		defer cancel()
		go func() {
			select {
			case <-opts.signals:
				cancel()
			case <-ctx.Done():
			}
		}()
		return 0, s.runHTTP(ctx, server, in, out, opts)
	}
	code, err := s.runStdio(ctx, server, in, out, opts)
	if errors.As(err, new(startError)) {
		turnAway(ctx, in, out, fmt.Errorf("%s: %w", server.Name, err))
	}
	return code, err
}

// turnAway answers the agent's first call with why there is no server: agents
// show that, where they would say of one that just ended no more than that.
func turnAway(ctx context.Context, in io.Reader, out io.Writer, why error) {
	done := make(chan struct{})
	go func() {
		defer close(done)
		br := bufio.NewReader(in)
		for {
			line, err := br.ReadBytes('\n')
			if messages, bad := readMessages(line); bad == nil && len(bytes.TrimSpace(line)) > 0 {
				for _, m := range messages {
					if m.isRequest() {
						(&lines{w: out}).write(failure(m.ID, codeServer, why.Error()))
						return
					}
				}
			}
			if err != nil {
				return
			}
		}
	}()
	select {
	case <-done:
	case <-ctx.Done():
	case <-time.After(10 * time.Second):
	}
}
