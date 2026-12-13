package pullrequest

import (
	"regexp"
	"strings"
)

const (
	logPaneLines  = 400
	logBriefLines = 60
	logBriefBytes = 6 * 1024
	maxBriefLogs  = 5
)

var (
	ansi      = regexp.MustCompile(`\x1b\[[0-9;]*[A-Za-z]`)
	logStamp  = regexp.MustCompile(`^\d{4}-\d\d-\d\dT[\d:.]+Z ?`)
	errorLine = regexp.MustCompile(`(?i)\b(error|failed|failure|exception|fatal|panic)\b|##\[error\]`)
)

// CheckLog is a GitHub Actions job's failed-step log, tidied for reading.
func (s *Service) CheckLog(cwd, jobID string) CheckLogResult {
	if !isDigits(jobID) {
		return CheckLogResult{Error: "This check has no log here. Open it on GitHub."}
	}
	v := s.cache.do("log|"+jobID+"|"+cwd, ttlLog, false, func() (any, bool) {
		r := s.gh(cwd, "run", "view", "--job", jobID, "--log-failed")
		if r.Code == 0 && strings.TrimSpace(r.Stdout) == "" {
			// No failed step (cancelled, still running): the whole log's end.
			r = s.gh(cwd, "run", "view", "--job", jobID, "--log")
		}
		if r.Code != 0 {
			return CheckLogResult{Error: errText(r)}, false
		}
		log := cleanLog(r.Stdout)
		if log == "" {
			return CheckLogResult{OK: true, Log: ""}, false
		}
		return CheckLogResult{OK: true, Log: log}, true
	})
	res := v.(CheckLogResult)
	if res.OK {
		res.Log = tailLines(res.Log, logPaneLines)
	}
	return res
}

// cleanLog turns gh's "job<TAB>step<TAB>time text" rows into plain lines,
// with a "── step" marker where the step changes.
func cleanLog(raw string) string {
	var b strings.Builder
	step := ""
	for _, line := range strings.Split(strings.ReplaceAll(raw, "\r", ""), "\n") {
		text := line
		if parts := strings.SplitN(line, "\t", 3); len(parts) == 3 {
			if parts[1] != step {
				step = parts[1]
				b.WriteString("── " + step + "\n")
			}
			text = parts[2]
		}
		text = ansi.ReplaceAllString(logStamp.ReplaceAllString(text, ""), "")
		b.WriteString(strings.TrimPrefix(text, "\ufeff"))
		b.WriteByte('\n')
	}
	return strings.TrimRight(b.String(), "\n")
}

func tailLines(text string, n int) string {
	lines := strings.Split(text, "\n")
	if len(lines) <= n {
		return text
	}
	return strings.Join(lines[len(lines)-n:], "\n")
}

// excerptLog keeps the end of a log plus earlier lines that look like the
// error, within a byte budget that keeps the end.
func excerptLog(text string) string {
	lines := strings.Split(text, "\n")
	start := len(lines) - logBriefLines
	if start < 0 {
		start = 0
	}
	var earlier []string
	for _, l := range lines[:start] {
		if errorLine.MatchString(l) {
			earlier = append(earlier, l)
		}
	}
	if len(earlier) > 10 {
		earlier = earlier[len(earlier)-10:]
	}
	parts := earlier
	if len(earlier) > 0 {
		parts = append(parts, "…")
	}
	out := strings.TrimSpace(strings.Join(append(parts, lines[start:]...), "\n"))
	if len(out) > logBriefBytes {
		out = "…\n" + out[len(out)-logBriefBytes:]
	}
	return out
}
