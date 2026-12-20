package agentusage

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"qterm/internal/filecache"
)

const museCLITimeout = 10 * time.Second

func init() {
	Register(museProvider{})
}

type museProvider struct{}

func (museProvider) IDs() []string { return []string{"muse"} }

func (museProvider) Fill(r *Report, ref AdapterRef) {
	home, err := os.UserHomeDir()
	if err != nil {
		return
	}
	var limits *Limits
	var wg sync.WaitGroup
	wg.Add(1)
	go func() {
		defer wg.Done()
		limits = museProvider{}.Limits(ref)
	}()
	scanMuseSessions(r, filepath.Join(home, ".muse", "sessions"))
	wg.Wait()
	r.Limits = limits
}

func (museProvider) Limits(ref AdapterRef) *Limits {
	bin := ref.Path
	if bin == "" {
		bin = userLookPath("muse")
	}
	if bin == "" {
		return nil
	}
	return liveLimits.get("muse:"+bin, ref.Fresh, func() *Limits { return fetchMuseLimits(bin) })
}

func museWindow(fallback string, raw map[string]any) *Window {
	if raw == nil {
		return nil
	}
	pct, ok := firstNum(raw["usedPercent"], raw["used_percent"], raw["utilization"], raw["percent"])
	if !ok {
		used, okU := num(raw["used"])
		limit, okL := num(raw["limit"])
		if okU && okL && limit > 0 {
			pct, ok = used/limit*100, true
		}
	}
	if !ok {
		return nil
	}
	label := firstStr(raw["label"], raw["name"])
	if label == "" {
		label = fallback
	}
	w := pctWindow(label, pct, firstPresent(raw["resetsAt"], raw["resets_at"], raw["resetAt"], raw["reset_at"]))
	return &w
}

func fetchMuseLimits(bin string) *Limits {
	out, ok := runCommandWithTimeout(bin, []string{"usage", "--json"}, museCLITimeout)
	if !ok {
		return nil
	}
	raw := string(out)
	start := strings.IndexByte(raw, '{')
	if start < 0 {
		return nil
	}
	var parsed map[string]any
	if json.Unmarshal([]byte(raw[start:]), &parsed) != nil {
		return nil
	}
	var windows []Window
	list, _ := parsed["windows"].([]any)
	if list == nil {
		list, _ = parsed["limits"].([]any)
	}
	for _, item := range list {
		if w := museWindow("Limit", asMap(item)); w != nil {
			windows = append(windows, *w)
		}
	}
	if len(windows) == 0 {
		for _, f := range []struct {
			key, label string
			kind       WindowKind
		}{
			{"session", "Session limit", WindowKindSession},
			{"weekly", "Weekly limit", WindowKindWeekly},
			{"monthly", "Monthly limit", WindowKindMonthly},
		} {
			if w := museWindow(f.label, asMap(parsed[f.key])); w != nil {
				windows = append(windows, w.tagged(f.kind, false))
			}
		}
	}
	return liveLimitsOf(windows, str(parsed["plan"]))
}

var museSessionCache = filecache.New[[]tokenRec](10_000)

func parseMuseSessionFile(file string) ([]tokenRec, bool) {
	var recs []tokenRec
	ok := eachJSONLine(file, "usage", func(row map[string]any) {
		msg := asMap(row["message"])
		usage := asMap(row["usage"])
		if usage == nil {
			usage = asMap(msg["usage"])
		}
		if usage == nil {
			return
		}
		rec := tokenRec{
			inputTokens:         tokenCount(usage["input_tokens"], usage["inputTokens"], usage["prompt_tokens"]),
			outputTokens:        tokenCount(usage["output_tokens"], usage["outputTokens"], usage["completion_tokens"]),
			cacheReadTokens:     tokenCount(usage["cache_read_input_tokens"], usage["cacheReadTokens"]),
			cacheCreationTokens: tokenCount(usage["cache_creation_input_tokens"], usage["cacheCreationTokens"]),
		}
		if rec.total() == 0 {
			return
		}
		rec.model = modelOr(firstPresent(row["model"], msg["model"]), "muse")
		rec.atMs = tsMillis(firstPresent(row["timestamp"], row["createdAt"]))
		recs = append(recs, rec)
	})
	return recs, ok
}

func scanMuseSessions(r *Report, root string) {
	acc := newReportAccumulator()
	for _, file := range listFiles(root, func(n string) bool { return n == "session.jsonl" }) {
		recs, mtime, ok := museSessionCache.Get(file, func() ([]tokenRec, bool) { return parseMuseSessionFile(file) })
		if !ok || len(recs) == 0 {
			continue
		}
		for _, rec := range recs {
			at := rec.atMs
			if at == 0 {
				at = mtime
			}
			acc.add(rec.model, rec.inputTokens, rec.outputTokens, rec.cacheReadTokens, rec.cacheCreationTokens, rec.total(), at)
		}
		acc.addSession()
	}
	acc.flush(r)
}
