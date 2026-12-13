package pullrequest

import (
	"strconv"
	"strings"
)

// GetDiff returns the PR's patch, or one file of it. The whole patch is read
// once per head commit and every file click after that is served from it.
func (s *Service) GetDiff(cwd string, number int, path, head string) DiffResult {
	if head == "" {
		if d := s.cachedDetail(cwd, number); d != nil {
			head = d.HeadOid
		}
	}
	ttl := ttlDiff
	if head == "" {
		ttl = ttlDetail
	}
	v := s.cache.do(prKey("diff", number, cwd)+"|"+head, ttl, false, func() (any, bool) {
		d := s.diffNow(cwd, number)
		return d, d.OK
	})
	res := v.(DiffResult)
	if res.OK && strings.TrimSpace(path) != "" {
		res.Diff = filterDiffPath(res.Diff, path)
	}
	return res
}

func (s *Service) diffNow(cwd string, number int) DiffResult {
	r := s.gh(cwd, "pr", "diff", strconv.Itoa(number), "--color", "never")
	if r.Code == 0 {
		return DiffResult{OK: true, Diff: r.Stdout}
	}
	// GitHub refuses very large diffs; the local repo has no such limit.
	if d := s.cachedDetail(cwd, number); d != nil && isCommitHash(d.BaseOid) && isCommitHash(d.HeadOid) {
		local := s.git(cwd, "diff", "--no-color", "--no-ext-diff", "-M", d.BaseOid+"..."+d.HeadOid)
		if local.Code == 0 {
			return DiffResult{OK: true, Diff: local.Stdout}
		}
	}
	return DiffResult{Error: errText(r)}
}

// ListReviewThreads is the threads part of the (cached) detail.
func (s *Service) ListReviewThreads(cwd string, number int) ThreadsResult {
	d := s.GetDetail(cwd, number, false)
	if !d.OK {
		return ThreadsResult{Threads: []ReviewThread{}, Error: d.Error}
	}
	return ThreadsResult{OK: true, Threads: d.PR.Threads}
}

// HeadCommit is the PR's head commit, from the cached detail.
func (s *Service) HeadCommit(cwd string, number int) string {
	d := s.GetDetail(cwd, number, false)
	if !d.OK {
		return ""
	}
	return d.PR.HeadOid
}

func filterDiffPath(diff, want string) string {
	want = strings.TrimPrefix(want, "./")
	var b strings.Builder
	include := false
	for _, line := range strings.SplitAfter(diff, "\n") {
		if strings.HasPrefix(line, "diff --git ") {
			head := strings.TrimRight(line, "\n")
			include = strings.HasSuffix(head, " b/"+want) || strings.Contains(head, " a/"+want+" ") ||
				strings.HasSuffix(head, " \"b/"+want+"\"")
		}
		if include {
			b.WriteString(line)
		}
	}
	return b.String()
}
