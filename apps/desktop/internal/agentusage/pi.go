package agentusage

import (
	"os"
	"path/filepath"
	"strings"

	"qterm/internal/filecache"
)

func init() {
	Register(piProvider{})
}

type piProvider struct{}

func (piProvider) IDs() []string { return []string{"pi"} }

func (piProvider) Fill(r *Report, _ AdapterRef) {
	home, err := os.UserHomeDir()
	if err != nil {
		return
	}
	scanPiSessions(r, filepath.Join(home, ".pi", "agent", "sessions"))
}

var piSessionCache = filecache.New[[]tokenRec](10_000)

func parsePiSessionFile(file string) ([]tokenRec, bool) {
	var recs []tokenRec
	ok := eachJSONLine(file, `"usage"`, func(row map[string]any) {
		msg := asMap(row["message"])
		usage := asMap(msg["usage"])
		if usage == nil {
			usage = asMap(row["usage"])
		}
		if usage == nil {
			return
		}
		rec := tokenRec{
			inputTokens:         tokenCount(usage["input"], usage["input_tokens"], usage["inputTokens"]),
			outputTokens:        tokenCount(usage["output"], usage["output_tokens"], usage["outputTokens"]),
			cacheReadTokens:     tokenCount(usage["cacheRead"], usage["cache_read_input_tokens"], usage["cacheReadTokens"]),
			cacheCreationTokens: tokenCount(usage["cacheWrite"], usage["cache_creation_input_tokens"], usage["cacheCreationTokens"]),
		}
		if rec.total() == 0 {
			return
		}
		rec.model = modelOr(firstPresent(msg["model"], row["model"]), "pi")
		if cost, ok := usage["cost"].(map[string]any); ok {
			if c, ok := num(cost["total"]); ok {
				rec.costUSD = &c
			}
		} else if c, ok := num(usage["cost"]); ok {
			rec.costUSD = &c
		}
		rec.atMs = tsMillis(firstPresent(msg["timestamp"], row["timestamp"]))
		recs = append(recs, rec)
	})
	return recs, ok
}

// scanPiSessions adds tokens per model; Pi records its own spend, which wins
// over the price-table estimate when present.
func scanPiSessions(r *Report, root string) {
	acc := newReportAccumulator()
	reported := map[string]float64{}
	for _, file := range listFiles(root, func(n string) bool { return strings.HasSuffix(n, ".jsonl") }) {
		recs, mtime, ok := piSessionCache.Get(file, func() ([]tokenRec, bool) { return parsePiSessionFile(file) })
		if !ok || len(recs) == 0 {
			continue
		}
		for _, rec := range recs {
			at := rec.atMs
			if at == 0 {
				at = mtime
			}
			acc.add(rec.model, rec.inputTokens, rec.outputTokens, rec.cacheReadTokens, rec.cacheCreationTokens, rec.total(), at)
			if rec.costUSD != nil {
				reported[rec.model] += *rec.costUSD
			}
		}
		acc.addSession()
	}
	acc.flush(r)
	for i := range r.ByModel {
		if c, ok := reported[r.ByModel[i].Model]; ok {
			c := c
			r.ByModel[i].CostUSD = &c
		}
	}
}
