package pullrequest

import "strings"

// BranchPR is the PR for whatever branch cwd has checked out. Answers are
// shared per repository and branch, so every session on one branch (and
// every worktree of one repo) costs one gh call per TTL.
func (s *Service) BranchPR(cwd string) Lookup {
	if strings.TrimSpace(cwd) == "" {
		return Lookup{}
	}
	type where struct{ repo, branch string }
	w := s.cache.do("where|"+cwd, ttlBranch, false, func() (any, bool) {
		r := s.git(cwd, "rev-parse", "--path-format=absolute", "--git-common-dir", "--abbrev-ref", "HEAD")
		if r.Code != 0 {
			return where{}, true
		}
		lines := strings.Split(strings.TrimSpace(r.Stdout), "\n")
		if len(lines) < 2 {
			return where{}, true
		}
		return where{repo: strings.TrimSpace(lines[0]), branch: strings.TrimSpace(lines[1])}, true
	}).(where)
	if w.repo == "" || w.branch == "" || w.branch == "HEAD" {
		return Lookup{Available: true}
	}
	v := s.cache.do("branchpr|"+w.repo+"|"+w.branch, ttlLookup, false, func() (any, bool) {
		return s.lookupNow(cwd), true
	})
	return v.(Lookup)
}
