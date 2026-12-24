package agentusage

import "time"

// reportAccumulator aggregates per-model, per-day, and time-range token counts
// before flushing them into a Report.
type reportAccumulator struct {
	models   map[string]*ModelStat
	days     map[string]int64
	first    int64
	last     int64
	sessions int
}

func newReportAccumulator() *reportAccumulator {
	return &reportAccumulator{
		models: map[string]*ModelStat{},
		days:   map[string]int64{},
	}
}

func (a *reportAccumulator) add(model string, input, output, cacheRead, cacheCreate, total, atMs int64) {
	if total <= 0 {
		total = input + output + cacheRead + cacheCreate
	}
	if total <= 0 {
		return
	}
	if model == "" {
		model = "unknown"
	}
	m := a.models[model]
	if m == nil {
		m = &ModelStat{Model: model}
		a.models[model] = m
	}
	m.InputTokens += input
	m.OutputTokens += output
	m.CacheReadTokens += cacheRead
	m.CacheCreationTokens += cacheCreate
	m.TotalTokens += total

	if atMs > 0 {
		day := time.UnixMilli(atMs).Local().Format("2006-01-02")
		a.days[day] += total
		if a.first == 0 || atMs < a.first {
			a.first = atMs
		}
		if atMs > a.last {
			a.last = atMs
		}
	}
}

func (a *reportAccumulator) addRecord(rec usageRec) {
	a.add(rec.model, rec.inputTokens, rec.outputTokens, rec.cacheReadTokens, rec.cacheCreationTokens, rec.total(), rec.tsMs)
	if m := a.models[rec.model]; m != nil && rec.costUSD != nil {
		if m.CostUSD == nil {
			m.CostUSD = new(float64)
		}
		*m.CostUSD += *rec.costUSD
	}
}

func (a *reportAccumulator) flush(r *Report) {
	r.Totals = Totals{Sessions: a.sessions}
	for _, m := range a.models {
		r.Totals.InputTokens += m.InputTokens
		r.Totals.OutputTokens += m.OutputTokens
		r.Totals.CacheReadTokens += m.CacheReadTokens
		r.Totals.CacheCreationTokens += m.CacheCreationTokens
		r.Totals.TotalTokens += m.TotalTokens
		r.ByModel = append(r.ByModel, *m)
	}
	for day, total := range a.days {
		r.Daily = append(r.Daily, DayStat{Date: day, TotalTokens: total})
	}
	if a.first > 0 {
		first := a.first
		r.FirstAt = &first
	}
	if a.last > 0 {
		last := a.last
		r.LastAt = &last
	}
}
