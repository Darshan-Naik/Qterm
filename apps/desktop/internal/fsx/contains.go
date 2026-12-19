package fsx

import (
	"bufio"
	"bytes"
	"context"
	"os"
	"os/exec"
	"strings"
	"sync"
)

// filesPerRipgrep keeps one ripgrep call's argument list well under the
// system limit.
const filesPerRipgrep = 400

// FilesContaining reports which of the given files contain query, ignoring
// case, as a literal (not a pattern). Ripgrep when it is installed, a
// streaming scan otherwise. Stops early when ctx is cancelled.
func FilesContaining(ctx context.Context, files []string, query string) map[string]bool {
	out := map[string]bool{}
	if strings.TrimSpace(query) == "" || len(files) == 0 {
		return out
	}
	if _, err := exec.LookPath("rg"); err == nil {
		if hits, ok := filesContainingRipgrep(ctx, files, query); ok {
			return hits
		}
	}
	return filesContainingScan(ctx, files, query)
}

func filesContainingRipgrep(ctx context.Context, files []string, query string) (map[string]bool, bool) {
	out := map[string]bool{}
	for start := 0; start < len(files); start += filesPerRipgrep {
		end := min(start+filesPerRipgrep, len(files))
		args := []string{"--files-with-matches", "--fixed-strings", "--ignore-case", "--no-messages", "--", query}
		args = append(args, files[start:end]...)
		cmd := exec.CommandContext(ctx, "rg", args...)
		raw, err := cmd.Output()
		if ctx.Err() != nil {
			return out, true
		}
		// Exit 1 is "no match"; anything else means ripgrep couldn't run.
		if err != nil {
			if ee, ok := err.(*exec.ExitError); !ok || ee.ExitCode() != 1 {
				return nil, false
			}
		}
		for _, line := range strings.Split(string(raw), "\n") {
			if line = strings.TrimSpace(line); line != "" {
				out[line] = true
			}
		}
	}
	return out, true
}

func filesContainingScan(ctx context.Context, files []string, query string) map[string]bool {
	needle := bytes.ToLower([]byte(query))
	out := map[string]bool{}
	var mu sync.Mutex
	work := make(chan string)
	var wg sync.WaitGroup
	for i := 0; i < scanWorkers; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for path := range work {
				if fileContainsFold(ctx, path, needle) {
					mu.Lock()
					out[path] = true
					mu.Unlock()
				}
			}
		}()
	}
	for _, f := range files {
		if ctx.Err() != nil {
			break
		}
		work <- f
	}
	close(work)
	wg.Wait()
	return out
}

func fileContainsFold(ctx context.Context, path string, needle []byte) bool {
	f, err := os.Open(path)
	if err != nil {
		return false
	}
	defer f.Close()
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 64*1024), 16*1024*1024)
	for sc.Scan() {
		if ctx.Err() != nil {
			return false
		}
		if bytes.Contains(bytes.ToLower(sc.Bytes()), needle) {
			return true
		}
	}
	return false
}
