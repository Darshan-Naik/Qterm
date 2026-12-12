package pullrequest

import (
	"context"
	"strings"
	"sync"
)

// fakeRunner answers by the first matching command prefix and counts calls.
type fakeRunner struct {
	mu      sync.Mutex
	answers []fakeAnswer
	calls   []string
}

type fakeAnswer struct {
	prefix string
	res    Result
}

func (f *fakeRunner) on(prefix string, res Result) *fakeRunner {
	f.answers = append(f.answers, fakeAnswer{prefix, res})
	return f
}

func (f *fakeRunner) run(_ context.Context, dir, name string, args ...string) Result {
	line := name + " " + strings.Join(args, " ")
	f.mu.Lock()
	f.calls = append(f.calls, dir+"$ "+line)
	f.mu.Unlock()
	for _, a := range f.answers {
		if strings.HasPrefix(line, a.prefix) {
			return a.res
		}
	}
	return Result{Stderr: "unexpected: " + line, Code: 1}
}

func (f *fakeRunner) count(prefix string) int {
	f.mu.Lock()
	defer f.mu.Unlock()
	n := 0
	for _, c := range f.calls {
		if _, line, _ := strings.Cut(c, "$ "); strings.HasPrefix(line, prefix) {
			n++
		}
	}
	return n
}

func ok(stdout string) Result { return Result{Stdout: stdout} }
