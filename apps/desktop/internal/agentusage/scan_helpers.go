package agentusage

import (
	"bufio"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
)

// tokenRec is one usage-bearing record from a transcript.
type tokenRec struct {
	model               string
	inputTokens         int64
	outputTokens        int64
	cacheReadTokens     int64
	cacheCreationTokens int64
	costUSD             *float64
	atMs                int64
}

func (r tokenRec) total() int64 {
	return r.inputTokens + r.outputTokens + r.cacheReadTokens + r.cacheCreationTokens
}

// listFiles walks root for files accepted by keep.
func listFiles(root string, keep func(name string) bool) []string {
	var out []string
	_ = filepath.WalkDir(root, func(path string, d os.DirEntry, err error) error {
		if err != nil || d == nil {
			return nil
		}
		if !d.IsDir() && keep(d.Name()) {
			out = append(out, path)
		}
		return nil
	})
	return out
}

// eachJSONLine decodes every line containing marker as a JSON object.
func eachJSONLine(file, marker string, fn func(map[string]any)) bool {
	f, err := os.Open(file)
	if err != nil {
		return false
	}
	defer f.Close()
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 0, 64*1024), 8*1024*1024)
	for sc.Scan() {
		line := sc.Bytes()
		if len(line) == 0 || (marker != "" && !strings.Contains(string(line), marker)) {
			continue
		}
		var row map[string]any
		if json.Unmarshal(line, &row) != nil {
			continue
		}
		fn(row)
	}
	return true
}

func asMap(v any) map[string]any {
	m, _ := v.(map[string]any)
	return m
}

func tokenCount(vals ...any) int64 {
	if n, ok := firstNum(vals...); ok && n > 0 {
		return int64(n)
	}
	return 0
}

// tsMillis reads a timestamp as epoch seconds/ms or an RFC 3339 string.
func tsMillis(v any) int64 {
	if n, ok := v.(float64); ok && n > 0 {
		if n > 1e12 {
			return int64(n)
		}
		return int64(n * 1000)
	}
	if s := str(v); s != "" {
		return parseTS(s)
	}
	return 0
}

func modelOr(v any, fallback string) string {
	if s := str(v); s != "" {
		return s
	}
	return fallback
}
