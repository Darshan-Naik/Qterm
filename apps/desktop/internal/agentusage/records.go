package agentusage

import (
	"bufio"
	"bytes"
	"encoding/json"
	"io/fs"
	"os"
	"path/filepath"

	"qterm/internal/filecache"
)

// usageRec is what one reply cost, as an agent's own records have it.
type usageRec struct {
	key                 string // tells repeats of one reply apart; may be empty
	session             string // when a file isn't a session by itself
	model               string
	inputTokens         int64
	outputTokens        int64
	cacheReadTokens     int64
	cacheCreationTokens int64
	costUSD             *float64 // what the agent says it cost
	tsMs                int64
}

func (r usageRec) total() int64 {
	return r.inputTokens + r.outputTokens + r.cacheReadTokens + r.cacheCreationTokens
}

// Finished sessions never change, so only files written since the last look
// are read again.
var recordCache = filecache.New[[]usageRec](20_000)

// scanFiles totals the records of every file into the report.
func scanFiles(r *Report, files []string, parse func(path string) ([]usageRec, bool)) {
	acc := newReportAccumulator()
	seen := map[string]struct{}{}
	sessions := map[string]struct{}{}
	for _, file := range files {
		recs, mtimeMs, ok := recordCache.Get(file, func() ([]usageRec, bool) { return parse(file) })
		if !ok {
			continue
		}
		for _, rec := range recs {
			if rec.key != "" {
				if _, dup := seen[rec.key]; dup {
					continue
				}
				seen[rec.key] = struct{}{}
			}
			if rec.tsMs == 0 {
				rec.tsMs = mtimeMs
			}
			acc.addRecord(rec)
			if rec.session == "" {
				rec.session = file
			}
			sessions[rec.session] = struct{}{}
		}
	}
	acc.sessions = len(sessions)
	acc.flush(r)
}

// jsonLines calls fn with every object of a JSONL file whose line holds
// marker, and reports whether the file could be read.
func jsonLines(path, marker string, fn func(line []byte, row fields)) bool {
	f, err := os.Open(path)
	if err != nil {
		return false
	}
	defer f.Close()
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 0, 64*1024), 16*1024*1024)
	for sc.Scan() {
		line := sc.Bytes()
		if !bytes.Contains(line, []byte(marker)) {
			continue
		}
		var row fields
		if json.Unmarshal(line, &row) == nil {
			fn(line, row)
		}
	}
	return true
}

// tokens reads one reply's counts under any of the names agents use.
func (f fields) tokens() usageRec {
	n := func(keys ...string) int64 {
		v, _ := f.number(keys...)
		return int64(v)
	}
	return usageRec{
		inputTokens:         n("input", "input_tokens", "inputTokens", "prompt_tokens"),
		outputTokens:        n("output", "output_tokens", "outputTokens", "completion_tokens"),
		cacheReadTokens:     n("cacheRead", "cache_read_input_tokens", "cache_read_tokens", "cacheReadTokens"),
		cacheCreationTokens: n("cacheWrite", "cache_creation_input_tokens", "cache_creation_tokens", "cacheCreationTokens"),
	}
}

// at reads a moment given as text, or as seconds or milliseconds.
func (f fields) at(keys ...string) int64 {
	for _, k := range keys {
		if s, ok := f[k].(string); ok {
			if ts := parseTS(s); ts > 0 {
				return ts
			}
		}
		if n, ok := toNumber(f[k]); ok && n > 0 {
			if n > 1e12 {
				return int64(n)
			}
			return int64(n * 1000)
		}
	}
	return 0
}

func listFiles(root string, match func(name string) bool) []string {
	var out []string
	_ = filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
		if err == nil && !d.IsDir() && match(d.Name()) {
			out = append(out, path)
		}
		return nil
	})
	return out
}

// replyParser reads session files whose lines carry a reply's usage, on the
// line or on the message in it.
func replyParser(fallbackModel string) func(path string) ([]usageRec, bool) {
	return func(path string) ([]usageRec, bool) {
		var recs []usageRec
		ok := jsonLines(path, `"usage"`, func(_ []byte, row fields) {
			msg := row.object("message")
			usage := msg.object("usage")
			if usage == nil {
				usage = row.object("usage")
			}
			rec := usage.tokens()
			if rec.total() == 0 {
				return
			}
			if rec.model = msg.text("model"); rec.model == "" {
				rec.model = row.text("model")
			}
			if rec.model == "" {
				rec.model = fallbackModel
			}
			if rec.tsMs = msg.at("timestamp"); rec.tsMs == 0 {
				rec.tsMs = row.at("timestamp", "createdAt")
			}
			if cost, ok := usage.number("cost"); ok {
				rec.costUSD = &cost
			} else if cost, ok := usage.object("cost").number("total"); ok {
				rec.costUSD = &cost
			}
			recs = append(recs, rec)
		})
		return recs, ok
	}
}
