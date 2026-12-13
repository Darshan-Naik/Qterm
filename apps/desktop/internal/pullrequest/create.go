package pullrequest

import (
	"sort"
	"strings"
)

const maxBases = 200

// CreateDefaults reads the branch, its upstream, candidate bases and a title
// and body from the branch's commits. All local git, plus one gh call when
// the remote's default branch isn't known locally.
func (s *Service) CreateDefaults(cwd string) CreateDefaults {
	branch := strings.TrimSpace(s.git(cwd, "symbolic-ref", "--quiet", "--short", "HEAD").Stdout)
	if branch == "" {
		return CreateDefaults{Error: "Check out a branch first.", Bases: []string{}}
	}
	remote := s.remote(cwd)
	out := CreateDefaults{OK: true, Branch: branch, Bases: []string{}}
	out.HasUpstream = s.git(cwd, "rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{upstream}").Code == 0

	def := strings.TrimPrefix(strings.TrimSpace(s.git(cwd, "symbolic-ref", "--quiet", "--short", "refs/remotes/"+remote+"/HEAD").Stdout), remote+"/")
	if def == "" {
		r := s.gh(cwd, "repo", "view", "--json", "defaultBranchRef", "--jq", ".defaultBranchRef.name")
		def = strings.TrimSpace(r.Stdout)
	}
	refs := s.git(cwd, "for-each-ref", "--format=%(refname:short)", "refs/remotes/"+remote)
	out.Bases = parseBases(refs.Stdout, remote, branch, def)
	out.Base = def
	if out.Base == "" && len(out.Bases) > 0 {
		out.Base = out.Bases[0]
	}
	if out.Base != "" {
		log := s.git(cwd, "log", "--reverse", "--max-count=50", "--format=%s%x1f%b%x1e", remote+"/"+out.Base+"..HEAD")
		out.Title, out.Body, out.Commits = fillFromCommits(log.Stdout, branch)
	} else {
		out.Title = humanizeBranch(branch)
	}
	return out
}

// remote is "origin" when present, else the first remote.
func (s *Service) remote(cwd string) string {
	names := strings.Fields(s.git(cwd, "remote").Stdout)
	for _, n := range names {
		if n == "origin" {
			return n
		}
	}
	if len(names) > 0 {
		return names[0]
	}
	return "origin"
}

func parseBases(raw, remote, branch, def string) []string {
	seen := map[string]bool{}
	var out []string
	for _, line := range strings.Split(raw, "\n") {
		name := strings.TrimPrefix(strings.TrimSpace(line), remote+"/")
		if name == "" || name == "HEAD" || name == remote || name == branch || seen[name] {
			continue
		}
		seen[name] = true
		out = append(out, name)
	}
	sort.SliceStable(out, func(i, j int) bool {
		if (out[i] == def) != (out[j] == def) {
			return out[i] == def
		}
		return out[i] < out[j]
	})
	if def != "" && !seen[def] && def != branch {
		out = append([]string{def}, out...)
	}
	if len(out) > maxBases {
		out = out[:maxBases]
	}
	if out == nil {
		out = []string{}
	}
	return out
}

// fillFromCommits: one commit gives its subject and body; several give the
// first subject and a list of all of them.
func fillFromCommits(raw, branch string) (title, body string, count int) {
	type commit struct{ subject, body string }
	var commits []commit
	for _, rec := range strings.Split(raw, "\x1e") {
		rec = strings.Trim(rec, "\n")
		if rec == "" {
			continue
		}
		subject, b, _ := strings.Cut(rec, "\x1f")
		commits = append(commits, commit{strings.TrimSpace(subject), strings.TrimSpace(b)})
	}
	switch len(commits) {
	case 0:
		return humanizeBranch(branch), "", 0
	case 1:
		return commits[0].subject, commits[0].body, 1
	}
	lines := make([]string, 0, len(commits))
	for _, c := range commits {
		lines = append(lines, "- "+c.subject)
	}
	return commits[0].subject, strings.Join(lines, "\n"), len(commits)
}

func humanizeBranch(branch string) string {
	name := branch
	if i := strings.LastIndex(name, "/"); i >= 0 {
		name = name[i+1:]
	}
	name = strings.TrimSpace(strings.NewReplacer("-", " ", "_", " ").Replace(name))
	if name == "" {
		return branch
	}
	return strings.ToUpper(name[:1]) + name[1:]
}

// Create pushes the branch first when it has no upstream, then opens the PR
// with --head so gh never asks where to push.
func (s *Service) Create(cwd string, opts CreateOptions) ActionResult {
	title := strings.TrimSpace(opts.Title)
	if title == "" {
		return ActionResult{Error: "Add a title."}
	}
	branch := strings.TrimSpace(s.git(cwd, "symbolic-ref", "--quiet", "--short", "HEAD").Stdout)
	if branch == "" {
		return ActionResult{Error: "Check out a branch first."}
	}
	if s.git(cwd, "rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{upstream}").Code != 0 {
		push := s.git(cwd, "push", "-u", s.remote(cwd), "HEAD")
		if push.Code != 0 {
			return ActionResult{Error: "Push failed: " + firstLine(errText(push))}
		}
	}
	args := []string{"pr", "create", "--title", title, "--body", opts.Body, "--head", branch}
	if base := strings.TrimSpace(opts.Base); base != "" {
		args = append(args, "--base", base)
	}
	if opts.Draft {
		args = append(args, "--draft")
	}
	r := s.gh(cwd, args...)
	s.cache.drop("lookup|")
	s.cache.drop("list|")
	s.cache.drop("branchpr|")
	if r.Code != 0 {
		return ActionResult{Error: errText(r)}
	}
	url := ""
	for _, line := range strings.Split(r.Stdout, "\n") {
		if strings.HasPrefix(strings.TrimSpace(line), "http") {
			url = strings.TrimSpace(line)
		}
	}
	return ActionResult{OK: true, URL: url}
}

func firstLine(s string) string {
	line, _, _ := strings.Cut(strings.TrimSpace(s), "\n")
	return line
}
