package pi

import (
	"bufio"
	"encoding/json"
	"errors"
	"io"
	"os"
	"os/exec"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	requestTimeout = 60 * time.Second
	stderrKept     = 2000
)

var errStopped = errors.New("The agent stopped.")

// rpc is `pi --mode rpc`: one JSON object per line each way. Requests carry an
// id their response repeats; everything else Pi writes is an event.
type rpc struct {
	cmd     *exec.Cmd
	stdin   io.WriteCloser
	onEvent func(event map[string]any)
	onExit  func(stderr string)

	mu      sync.Mutex
	writeMu sync.Mutex
	pending map[string]chan map[string]any
	seq     int
	stopped bool
	stderr  []byte
	done    chan struct{}
}

func openRPC(bin string, args []string, cwd, sessionID string, onEvent func(map[string]any), onExit func(string)) (*rpc, error) {
	cmd := exec.Command(bin, args...)
	cmd.Dir = cwd
	cmd.Env = append(os.Environ(), "CLICOLOR=0", "GIT_TERMINAL_PROMPT=0", "QTERM_SESSION_ID="+sessionID)
	stdin, err := cmd.StdinPipe()
	if err != nil {
		return nil, err
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		_ = stdin.Close()
		return nil, err
	}
	r := &rpc{
		cmd: cmd, stdin: stdin, onEvent: onEvent, onExit: onExit,
		pending: map[string]chan map[string]any{}, done: make(chan struct{}),
	}
	cmd.Stderr = r
	if err := cmd.Start(); err != nil {
		_ = stdin.Close()
		return nil, err
	}
	go func() {
		r.read(stdout)
		_ = cmd.Wait()
		r.finish()
	}()
	return r, nil
}

// Write keeps the end of what Pi says on stderr, for when it dies.
func (r *rpc) Write(p []byte) (int, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.stderr = append(r.stderr, p...)
	if over := len(r.stderr) - stderrKept; over > 0 {
		r.stderr = append([]byte(nil), r.stderr[over:]...)
	}
	return len(p), nil
}

func (r *rpc) read(stdout io.Reader) {
	br := bufio.NewReaderSize(stdout, 64*1024)
	for {
		line, err := br.ReadBytes('\n')
		var msg map[string]any
		if json.Unmarshal(line, &msg) == nil && msg != nil {
			r.dispatch(msg)
		}
		if err != nil {
			return
		}
	}
}

func (r *rpc) dispatch(msg map[string]any) {
	if str(msg["type"]) != "response" {
		r.onEvent(msg)
		return
	}
	id := str(msg["id"])
	r.mu.Lock()
	ch := r.pending[id]
	delete(r.pending, id)
	r.mu.Unlock()
	if ch != nil {
		ch <- msg
	}
}

func (r *rpc) finish() {
	r.mu.Lock()
	r.stopped = true
	stderr := strings.TrimSpace(string(r.stderr))
	r.mu.Unlock()
	close(r.done)
	r.onExit(stderr)
}

// request sends a command and waits for its answer.
func (r *rpc) request(kind string, extra map[string]any) (map[string]any, error) {
	msg := map[string]any{"type": kind}
	for k, v := range extra {
		msg[k] = v
	}
	ch := make(chan map[string]any, 1)
	r.mu.Lock()
	r.seq++
	id := "req-" + strconv.Itoa(r.seq)
	r.pending[id] = ch
	r.mu.Unlock()
	defer func() {
		r.mu.Lock()
		delete(r.pending, id)
		r.mu.Unlock()
	}()
	msg["id"] = id
	if err := r.send(msg); err != nil {
		return nil, err
	}
	timer := time.NewTimer(requestTimeout)
	defer timer.Stop()
	select {
	case res := <-ch:
		if res["success"] == false {
			if text := str(res["error"]); text != "" {
				return nil, errors.New(text)
			}
			return nil, errors.New("The agent turned that down.")
		}
		return rec(res["data"]), nil
	case <-r.done:
		return nil, errStopped
	case <-timer.C:
		return nil, errors.New("The agent didn’t answer.")
	}
}

func (r *rpc) send(msg map[string]any) error {
	b, err := json.Marshal(msg)
	if err != nil {
		return err
	}
	r.mu.Lock()
	stopped := r.stopped
	r.mu.Unlock()
	if stopped {
		return errStopped
	}
	r.writeMu.Lock()
	defer r.writeMu.Unlock()
	_, err = r.stdin.Write(append(b, '\n'))
	return err
}

func (r *rpc) close() {
	r.writeMu.Lock()
	_ = r.stdin.Close()
	r.writeMu.Unlock()
	if r.cmd.Process != nil {
		_ = r.cmd.Process.Signal(os.Interrupt)
		go func() {
			timer := time.NewTimer(2 * time.Second)
			defer timer.Stop()
			select {
			case <-r.done:
			case <-timer.C:
				_ = r.cmd.Process.Kill()
			}
		}()
	}
}

func rec(v any) map[string]any {
	m, _ := v.(map[string]any)
	return m
}

func arr(v any) []any {
	a, _ := v.([]any)
	return a
}

func str(v any) string {
	s, _ := v.(string)
	return s
}

func num(v any) int {
	f, _ := v.(float64)
	return int(f)
}
