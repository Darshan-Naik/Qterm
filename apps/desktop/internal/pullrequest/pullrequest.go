package pullrequest

import (
	"encoding/json"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
)

type ghCheck struct {
	Typename     string `json:"__typename"`
	Name         string `json:"name"`
	Context      string `json:"context"`
	WorkflowName string `json:"workflowName"`
	Status       string `json:"status"`
	Conclusion   string `json:"conclusion"`
	State        string `json:"state"`
	DetailsURL   string `json:"detailsUrl"`
	TargetURL    string `json:"targetUrl"`
}

type ghAuthor struct {
	Login string `json:"login"`
}

type ghSummary struct {
	Number            int       `json:"number"`
	Title             string    `json:"title"`
	URL               string    `json:"url"`
	State             string    `json:"state"`
	IsDraft           bool      `json:"isDraft"`
	HeadRefName       string    `json:"headRefName"`
	BaseRefName       string    `json:"baseRefName"`
	StatusCheckRollup []ghCheck `json:"statusCheckRollup"`
}

type ghListItem struct {
	ghSummary
	Author    ghAuthor `json:"author"`
	UpdatedAt string   `json:"updatedAt"`
}

type ghDetail struct {
	ghSummary
	Body             string   `json:"body"`
	Author           ghAuthor `json:"author"`
	CreatedAt        string   `json:"createdAt"`
	UpdatedAt        string   `json:"updatedAt"`
	Additions        int      `json:"additions"`
	Deletions        int      `json:"deletions"`
	HeadRefOid       string   `json:"headRefOid"`
	BaseRefOid       string   `json:"baseRefOid"`
	Mergeable        string   `json:"mergeable"`
	MergeStateStatus string   `json:"mergeStateStatus"`
	ReviewDecision   string   `json:"reviewDecision"`
	Labels           []struct {
		Name string `json:"name"`
	} `json:"labels"`
	ReviewRequests []struct {
		Login string `json:"login"`
		Name  string `json:"name"`
		Slug  string `json:"slug"`
	} `json:"reviewRequests"`
	Files []struct {
		Path      string `json:"path"`
		Additions int    `json:"additions"`
		Deletions int    `json:"deletions"`
	} `json:"files"`
	Comments []struct {
		ID        string   `json:"id"`
		Author    ghAuthor `json:"author"`
		Body      string   `json:"body"`
		CreatedAt string   `json:"createdAt"`
		URL       string   `json:"url"`
	} `json:"comments"`
	Reviews []struct {
		ID          string   `json:"id"`
		Author      ghAuthor `json:"author"`
		Body        string   `json:"body"`
		State       string   `json:"state"`
		SubmittedAt string   `json:"submittedAt"`
	} `json:"reviews"`
}

const summaryFields = "number,title,url,state,isDraft,headRefName,baseRefName,statusCheckRollup"
const listFields = "number,title,url,state,isDraft,headRefName,baseRefName,author,updatedAt"
const detailFields = summaryFields + ",body,author,createdAt,updatedAt,additions,deletions,headRefOid,baseRefOid,mergeable,mergeStateStatus,reviewDecision,labels,reviewRequests,files,comments,reviews"

var (
	noPR      = regexp.MustCompile(`(?i)no pull requests found`)
	numbered  = regexp.MustCompile(`^#?(\d+)$`)
	actionJob = regexp.MustCompile(`/actions/runs/(\d+)/job/(\d+)`)
)

// LookupBranch is the PR for the branch checked out in cwd, any state.
func (s *Service) LookupBranch(cwd string, force bool) Lookup {
	v := s.cache.do("lookup|"+cwd, ttlLookup, force, func() (any, bool) {
		return s.lookupNow(cwd), true
	})
	return v.(Lookup)
}

func (s *Service) lookupNow(cwd string) Lookup {
	r := s.gh(cwd, "pr", "view", "--json", summaryFields)
	return parseLookup(r)
}

func parseLookup(r Result) Lookup {
	if r.Code != 0 {
		if noPR.MatchString(r.Stderr) {
			return Lookup{Available: true}
		}
		return Lookup{Reason: errText(r)}
	}
	var raw ghSummary
	if err := json.Unmarshal([]byte(r.Stdout), &raw); err != nil || raw.Number == 0 {
		return Lookup{Reason: "Could not read the pull request."}
	}
	sum := toSummary(raw)
	return Lookup{Available: true, PR: &sum}
}

// ListPRs is the newest few PRs in a state, or those whose title matches.
// A #number query also finds that PR in any state.
func (s *Service) ListPRs(cwd, query, state string, force bool) List {
	if state != "closed" {
		state = "open"
	}
	text := strings.TrimSpace(query)
	key := "list|" + state + "|" + text + "|" + cwd
	v := s.cache.do(key, ttlList, force, func() (any, bool) {
		l := s.listNow(cwd, text, state)
		return l, l.Available
	})
	return v.(List)
}

// maxIncluded bounds how many old PRs one list looks up by number.
const maxIncluded = 20

// WithOpen adds the PRs numbered in include that l lacks and that are still
// open. Each is looked up once per TTL, however often the list is read.
func (s *Service) WithOpen(cwd string, l List, include []int) List {
	have := map[int]bool{}
	for _, pr := range l.PRs {
		have[pr.Number] = true
	}
	var missing []int
	for _, n := range include {
		if n > 0 && !have[n] && len(missing) < maxIncluded {
			have[n] = true
			missing = append(missing, n)
		}
	}
	if len(missing) == 0 {
		return l
	}
	found := make([]*ListItem, len(missing))
	var wg sync.WaitGroup
	for i, n := range missing {
		wg.Add(1)
		go func() {
			defer wg.Done()
			found[i] = s.cache.do("one|"+strconv.Itoa(n)+"|"+cwd, ttlLookup, false, func() (any, bool) {
				it := s.viewOne(cwd, strconv.Itoa(n))
				return it, it != nil
			}).(*ListItem)
		}()
	}
	wg.Wait()
	// Not onto l's own slice: that one is kept.
	l.PRs = slices.Clone(l.PRs)
	for _, it := range found {
		if it != nil && (it.State == "open" || it.State == "draft") {
			l.PRs = append(l.PRs, *it)
		}
	}
	return l
}

// viewOne reads one PR as a list shows it, or nil.
func (s *Service) viewOne(cwd, number string) *ListItem {
	r := s.gh(cwd, "pr", "view", number, "--json", listFields+",statusCheckRollup")
	if r.Code != 0 {
		return nil
	}
	var raw ghListItem
	if json.Unmarshal([]byte(r.Stdout), &raw) != nil || raw.Number <= 0 {
		return nil
	}
	it := toListItem(raw)
	return &it
}

func (s *Service) listNow(cwd, text, state string) List {
	limit := 20
	if text != "" {
		limit = 30
	}
	search := ""
	m := numbered.FindStringSubmatch(text)
	if text != "" {
		search = text
		if m != nil {
			search = m[1]
		}
		search += " in:title"
	}
	args := func(fields string) []string {
		a := []string{"pr", "list", "--state", state, "--limit", strconv.Itoa(limit + 1), "--json", fields}
		if search != "" {
			a = append(a, "--search", search)
		}
		return a
	}
	var exact *ListItem
	var wg sync.WaitGroup
	if m != nil {
		wg.Add(1)
		go func() {
			defer wg.Done()
			exact = s.viewOne(cwd, m[1])
		}()
	}
	fields := listFields
	if state == "open" {
		// A finished PR's checks are history and slow to read.
		fields += ",statusCheckRollup"
	}
	r := s.gh(cwd, args(fields)...)
	if r.Code != 0 && state == "open" {
		// The rollup can push the query past GitHub's limits; the list matters more.
		r = s.gh(cwd, args(listFields)...)
	}
	wg.Wait()
	if r.Code != 0 {
		return List{PRs: []ListItem{}, Reason: errText(r)}
	}
	l := parseList(r.Stdout, limit)
	if exact != nil {
		out := []ListItem{*exact}
		for _, it := range l.PRs {
			if it.Number != exact.Number {
				out = append(out, it)
			}
		}
		l.PRs = out
	}
	return l
}

func parseList(stdout string, limit int) List {
	var raw []ghListItem
	if err := json.Unmarshal([]byte(stdout), &raw); err != nil {
		return List{PRs: []ListItem{}, Reason: "Could not read pull requests."}
	}
	more := len(raw) > limit
	if more {
		raw = raw[:limit]
	}
	items := make([]ListItem, 0, len(raw))
	for _, r := range raw {
		items = append(items, toListItem(r))
	}
	return List{Available: true, PRs: items, More: more}
}

func toListItem(r ghListItem) ListItem {
	return ListItem{Summary: toSummary(r.ghSummary), Author: login(r.Author), UpdatedAt: r.UpdatedAt}
}

// GetDetail reads one PR: gh's view plus the GraphQL extras gh has no flag for
// (threads, permissions, merge settings, reactions).
func (s *Service) GetDetail(cwd string, number int, force bool) DetailResult {
	v := s.cache.do(prKey("detail", number, cwd), ttlDetail, force, func() (any, bool) {
		d := s.detailNow(cwd, number)
		return d, d.OK
	})
	return v.(DetailResult)
}

// cachedDetail is the last good detail, however old, without calling gh.
func (s *Service) cachedDetail(cwd string, number int) *Detail {
	v, ok := s.cache.peek(prKey("detail", number, cwd))
	if !ok {
		return nil
	}
	return v.(DetailResult).PR
}

func (s *Service) detailNow(cwd string, number int) DetailResult {
	var (
		view   Result
		extras *ghExtras
		wg     sync.WaitGroup
	)
	wg.Add(2)
	go func() {
		defer wg.Done()
		view = s.gh(cwd, "pr", "view", strconv.Itoa(number), "--json", detailFields)
	}()
	go func() {
		defer wg.Done()
		repo, err := s.repo(cwd)
		if err == nil {
			extras = s.readExtras(cwd, repo, number)
		}
	}()
	wg.Wait()
	if view.Code != 0 {
		return DetailResult{Error: errText(view)}
	}
	var raw ghDetail
	if err := json.Unmarshal([]byte(view.Stdout), &raw); err != nil {
		return DetailResult{Error: "Could not read the pull request."}
	}
	d := buildDetail(raw, extras)
	if raw.State == "OPEN" && !d.BehindBase && !hasConflicts(raw) {
		d.BehindBase = s.behindBase(cwd, raw.BaseRefOid, raw.HeadRefOid)
	}
	return DetailResult{OK: true, PR: &d}
}

func hasConflicts(raw ghDetail) bool {
	return raw.Mergeable == "CONFLICTING" || raw.MergeStateStatus == "DIRTY"
}

// behindBase: GitHub calls a branch behind only where the repository insists
// on it being up to date, so elsewhere the commits are asked. That takes both
// being here already; when they aren't, nothing is said.
func (s *Service) behindBase(cwd, base, head string) bool {
	if !isCommitHash(base) || !isCommitHash(head) {
		return false
	}
	r := s.git(cwd, "merge-base", base, head)
	from := strings.TrimSpace(r.Stdout)
	return r.Code == 0 && from != "" && from != base
}

var reviewDecisions = map[string]string{
	"APPROVED":          "approved",
	"CHANGES_REQUESTED": "changes-requested",
	"REVIEW_REQUIRED":   "review-required",
}

var mergeMethodNames = map[string]string{"MERGE": "merge", "SQUASH": "squash", "REBASE": "rebase"}

func buildDetail(raw ghDetail, extras *ghExtras) Detail {
	d := Detail{
		Summary:        toSummary(raw.ghSummary),
		Body:           raw.Body,
		Author:         login(raw.Author),
		CreatedAt:      raw.CreatedAt,
		UpdatedAt:      raw.UpdatedAt,
		Additions:      raw.Additions,
		Deletions:      raw.Deletions,
		ReviewDecision: reviewDecisions[raw.ReviewDecision],
		Reviewers:      []string{},
		Labels:         []string{},
		CheckList:      toChecks(raw.StatusCheckRollup),
		Comments:       []Comment{},
		Reviews:        []Review{},
		Threads:        []ReviewThread{},
		Files:          []File{},
		HeadOid:        raw.HeadRefOid,
		BaseOid:        raw.BaseRefOid,
		MergeMethods:   []string{},
	}
	for _, l := range raw.Labels {
		d.Labels = append(d.Labels, l.Name)
	}
	for _, r := range raw.ReviewRequests {
		for _, name := range []string{r.Login, r.Slug, r.Name} {
			if name != "" {
				d.Reviewers = append(d.Reviewers, name)
				break
			}
		}
	}
	commentExtras := map[string]ghCommentExtras{}
	var repo *ghExtrasRepo
	if extras != nil && extras.Data.Repository != nil {
		repo = extras.Data.Repository
		d.ViewerLogin = extras.Data.Viewer.Login
		if pr := repo.PullRequest; pr != nil {
			for _, c := range pr.Comments.Nodes {
				commentExtras[c.ID] = c.ghCommentExtras
			}
		}
	}
	for _, c := range raw.Comments {
		cm := Comment{ID: c.ID, Kind: "issue", Author: login(c.Author), Body: c.Body, CreatedAt: c.CreatedAt, URL: c.URL}
		applyExtras(&cm, commentExtras[c.ID])
		d.Comments = append(d.Comments, cm)
	}
	for _, r := range raw.Reviews {
		// A COMMENTED review with no body only wraps its inline threads.
		if r.State == "PENDING" || (r.State == "COMMENTED" && strings.TrimSpace(r.Body) == "") {
			continue
		}
		d.Reviews = append(d.Reviews, Review{
			ID: r.ID, Author: login(r.Author),
			State: strings.ToLower(strings.ReplaceAll(r.State, "_", "-")),
			Body:  r.Body, SubmittedAt: r.SubmittedAt,
		})
	}
	for _, f := range raw.Files {
		d.Files = append(d.Files, File{Path: f.Path, Additions: f.Additions, Deletions: f.Deletions})
	}

	if repo != nil {
		if repo.SquashMergeAllowed {
			d.MergeMethods = append(d.MergeMethods, "squash")
		}
		if repo.MergeCommitAllowed {
			d.MergeMethods = append(d.MergeMethods, "merge")
		}
		if repo.RebaseMergeAllowed {
			d.MergeMethods = append(d.MergeMethods, "rebase")
		}
		d.DefaultMethod = mergeMethodNames[repo.ViewerDefaultMergeMethod]
		d.AutoMergeAllowed = repo.AutoMergeAllowed
		d.DeleteBranchDefault = repo.DeleteBranchOnMerge
		d.CanMerge = canMergePermissions[repo.ViewerPermission]
		if pr := repo.PullRequest; pr != nil {
			d.ViewerIsAuthor = pr.ViewerDidAuthor
			d.CanUpdate = pr.ViewerCanUpdateBranch
			d.CrossRepository = pr.IsCrossRepository
			if pr.AutoMergeRequest != nil {
				d.AutoMergeMethod = mergeMethodNames[pr.AutoMergeRequest.MergeMethod]
				if d.AutoMergeMethod == "" {
					d.AutoMergeMethod = "merge"
				}
			}
			d.Threads = toThreads(pr.ReviewThreads.Nodes)
		}
	}
	d.BehindBase = raw.State == "OPEN" && !hasConflicts(raw) && raw.MergeStateStatus == "BEHIND"
	d.MergeBlock = mergeBlock(mergeFacts{
		State: raw.State, IsDraft: raw.IsDraft, Mergeable: raw.Mergeable,
		MergeStateStatus: raw.MergeStateStatus, ReviewDecision: raw.ReviewDecision,
		StatusCheckRollup: raw.StatusCheckRollup,
	})
	if d.MergeBlock == "" && raw.State == "OPEN" {
		switch {
		case repo == nil:
			d.MergeBlock = "Couldn’t read the repository’s merge settings."
		case !d.CanMerge:
			d.MergeBlock = "You don’t have permission to merge here."
		case len(d.MergeMethods) == 0:
			d.MergeBlock = "This repository allows no merge method."
		}
	}
	return d
}

func toSummary(raw ghSummary) Summary {
	return Summary{
		Number:      raw.Number,
		Title:       raw.Title,
		URL:         raw.URL,
		State:       toState(raw.State, raw.IsDraft),
		Checks:      rollup(toChecks(raw.StatusCheckRollup)),
		HeadRefName: raw.HeadRefName,
		BaseRefName: raw.BaseRefName,
	}
}

func toState(state string, draft bool) string {
	switch state {
	case "MERGED":
		return "merged"
	case "CLOSED":
		return "closed"
	}
	if draft {
		return "draft"
	}
	return "open"
}

func toChecks(raw []ghCheck) []Check {
	out := make([]Check, 0, len(raw))
	for _, c := range raw {
		name := c.Name
		if name == "" {
			name = c.Context
		}
		if name == "" {
			name = c.WorkflowName
		}
		if name == "" {
			name = "check"
		}
		url := c.DetailsURL
		if url == "" {
			url = c.TargetURL
		}
		status := "pending"
		if c.Typename == "StatusContext" {
			switch c.State {
			case "SUCCESS":
				status = "passing"
			case "FAILURE", "ERROR":
				status = "failing"
			}
		} else if c.Status == "COMPLETED" {
			switch c.Conclusion {
			case "FAILURE", "CANCELLED", "TIMED_OUT", "ACTION_REQUIRED", "STARTUP_FAILURE":
				status = "failing"
			case "SKIPPED", "NEUTRAL":
				status = "skipped"
			default:
				status = "passing"
			}
		}
		check := Check{Name: name, Status: status, URL: url}
		if m := actionJob.FindStringSubmatch(url); m != nil {
			check.RunID, check.JobID = m[1], m[2]
		}
		out = append(out, check)
	}
	return out
}

func rollup(checks []Check) string {
	if len(checks) == 0 {
		return "none"
	}
	pending := false
	for _, c := range checks {
		if c.Status == "failing" {
			return "failing"
		}
		if c.Status == "pending" {
			pending = true
		}
	}
	if pending {
		return "pending"
	}
	return "passing"
}

type mergeFacts struct {
	State             string    `json:"state"`
	IsDraft           bool      `json:"isDraft"`
	Mergeable         string    `json:"mergeable"`
	MergeStateStatus  string    `json:"mergeStateStatus"`
	ReviewDecision    string    `json:"reviewDecision"`
	StatusCheckRollup []ghCheck `json:"statusCheckRollup"`
}

var canMergePermissions = map[string]bool{"ADMIN": true, "MAINTAIN": true, "WRITE": true}

// mergeBlock is GitHub's verdict as one short reason, or "" when it can merge.
func mergeBlock(pr mergeFacts) string {
	switch pr.State {
	case "MERGED":
		return "Already merged."
	case "CLOSED":
		return "This pull request is closed."
	}
	if pr.IsDraft {
		return "Drafts can’t merge. Mark it ready for review first."
	}
	if pr.Mergeable == "CONFLICTING" || pr.MergeStateStatus == "DIRTY" {
		return "Conflicts with the base branch. Resolve them locally and push."
	}
	switch pr.MergeStateStatus {
	case "CLEAN", "HAS_HOOKS":
		return ""
	case "BEHIND":
		return "Behind the base branch. Update the branch first."
	case "BLOCKED":
		switch pr.ReviewDecision {
		case "CHANGES_REQUESTED":
			return "A reviewer requested changes."
		case "REVIEW_REQUIRED":
			return "Needs an approving review."
		}
		if rollup(toChecks(pr.StatusCheckRollup)) == "failing" {
			return "Required checks are failing."
		}
		if rollup(toChecks(pr.StatusCheckRollup)) == "pending" {
			return "Required checks are still running."
		}
		return "Blocked by the repository’s rules."
	case "UNSTABLE":
		if rollup(toChecks(pr.StatusCheckRollup)) == "pending" {
			return "Checks are still running."
		}
		return "Checks are failing."
	}
	return "GitHub is still checking mergeability. Refresh in a moment."
}

func login(a ghAuthor) string {
	if a.Login == "" {
		return "ghost"
	}
	return a.Login
}
