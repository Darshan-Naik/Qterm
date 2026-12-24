package agentusage

import (
	"context"
	"time"
)

const museUsageTimeout = 10 * time.Second

func museLimits(ctx context.Context, m *Machine, ref AdapterRef) (*Limits, error) {
	if ref.Path == "" {
		return nil, nil
	}
	doc, err := m.askCLI(ctx, museUsageTimeout, ref.Path, "usage", "--json")
	if err != nil {
		return nil, err
	}
	return namedWindows(doc, []namedWindow{
		{"Session limit", KindSession, []string{"session"}},
		{"Weekly limit", KindWeekly, []string{"weekly"}},
		{"Monthly limit", KindMonthly, []string{"monthly"}},
	}, "windows", "limits"), nil
}

func scanMuse(r *Report, m *Machine) {
	files := listFiles(m.path(".muse", "sessions"), func(name string) bool { return name == "session.jsonl" })
	scanFiles(r, files, replyParser("muse"))
}
