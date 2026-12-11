package pullrequest

import (
	"bytes"
	"context"
	"encoding/json"
	"os"
	"os/exec"
	"regexp"
	"strconv"
	"strings"
	"time"
)

const (
	timeout = 30 * time.Second
	maxBuf  = 16 * 1024 * 1024
)

type Summary struct {
	Number      int    `json:"number"`
	Title       string `json:"title"`
	URL         string `json:"url"`
	State       string `json:"state"` // open | draft | merged | closed
	Checks      string `json:"checks"` // passing | failing | pending | none
	HeadRefName string `json:"headRefName"`
	BaseRefName string `json:"baseRefName"`
}

type Lookup struct {
	Available bool     `json:"available"`
	PR        *Summary `json:"pr"`
}

type ListItem struct {
	Summary
	Author    string `json:"author"`
	UpdatedAt string `json:"updatedAt"`
}

type List struct {
	Available bool       `json:"available"`
	PRs       []ListItem `json:"prs"`
	More      bool       `json:"more"`
}

type Check struct {
	Name   string `json:"name"`
	Status string `json:"status"` // passing | failing | pending | skipped
	URL    string `json:"url"`
}

type Comment struct {
	ID        string `json:"id"`
	Author    string `json:"author"`
	Body      string `json:"body"`
	CreatedAt string `json:"createdAt"`
	URL       string `json:"url"`
}

type Review struct {
	ID          string `json:"id"`
	Author      string `json:"author"`
	State       string `json:"state"`
	Body        string `json:"body"`
	SubmittedAt string `json:"submittedAt"`
}

type File struct {
	Path      string `json:"path"`
	Additions int    `json:"additions"`
	Deletions int    `json:"deletions"`
}

type Detail struct {
	Summary
	Body           string    `json:"body"`
	Author         string    `json:"author"`
	CreatedAt      string    `json:"createdAt"`
	UpdatedAt      string    `json:"updatedAt"`
	Additions      int       `json:"additions"`
	Deletions      int       `json:"deletions"`
	ReviewDecision string    `json:"reviewDecision"`
	Reviewers      []string  `json:"reviewers"`
	Labels         []string  `json:"labels"`
	CheckList      []Check   `json:"checkList"`
	Comments       []Comment `json:"comments"`
	Reviews        []Review  `json:"reviews"`
	Files          []File    `json:"files"`
	MergeBlock     string    `json:"mergeBlockReason"`
	ViewerIsAuthor bool      `json:"viewerIsAuthor"`
}

type DetailResult struct {
	OK    bool    `json:"ok"`
	PR    *Detail `json:"pr,omitempty"`
	Error string  `json:"error,omitempty"`
}

type ActionResult struct {
	OK    bool   `json:"ok"`
	Error string `json:"error,omitempty"`
	URL   string `json:"url,omitempty"`
}

type CreateOptions struct {
	Title string `json:"title"`
	Body  string `json:"body"`
	Base  string `json:"base"`
	Draft bool   `json:"draft"`
}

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
	Body            string `json:"body"`
	Author          ghAuthor
	CreatedAt       string `json:"createdAt"`
	UpdatedAt       string `json:"updatedAt"`
	Additions       int    `json:"additions"`
	Deletions       int    `json:"deletions"`
	Mergeable       string `json:"mergeable"`
	MergeStateStatus string `json:"mergeStateStatus"`
	ReviewDecision  string `json:"reviewDecision"`
	ViewerDidAuthor bool   `json:"viewerDidAuthor"`
	Labels          []struct {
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
const detailFields = summaryFields + ",body,author,createdAt,updatedAt,additions,deletions,mergeable,mergeStateStatus,reviewDecision,labels,reviewRequests,files,comments,reviews"

var noPR = regexp.MustCompile(`(?i)no pull requests found`)

func LookupBranch(cwd string) Lookup {
	out, errb, code := runGh(cwd, "pr", "view", "--json", summaryFields)
	if code != 0 {
		return Lookup{Available: noPR.MatchString(errb), PR: nil}
	}
	var raw ghSummary
	if err := json.Unmarshal([]byte(out), &raw); err != nil {
		return Lookup{Available: false}
	}
	s := toSummary(raw)
	return Lookup{Available: true, PR: &s}
}

func ListPRs(cwd, query, state string) List {
	if state != "closed" {
		state = "open"
	}
	text := strings.TrimSpace(query)
	limit := 20
	if text != "" {
		limit = 30
	}
	args := []string{"pr", "list", "--state", state, "--limit", strconv.Itoa(limit + 1), "--json"}
	fields := listFields
	if state == "open" {
		fields += ",statusCheckRollup"
	}
	args = append(args, fields)
	if text != "" {
		search := text
		if m := regexp.MustCompile(`^#?(\d+)$`).FindStringSubmatch(text); m != nil {
			search = m[1]
		}
		args = append(args, "--search", search+" in:title")
	}
	out, _, code := runGh(cwd, args...)
	if code != 0 && state == "open" {
		// Retry without check rollup when the heavier query fails.
		args = []string{"pr", "list", "--state", state, "--limit", strconv.Itoa(limit + 1), "--json", listFields}
		if text != "" {
			search := text
			if m := regexp.MustCompile(`^#?(\d+)$`).FindStringSubmatch(text); m != nil {
				search = m[1]
			}
			args = append(args, "--search", search+" in:title")
		}
		out, _, code = runGh(cwd, args...)
	}
	if code != 0 {
		return List{Available: false, PRs: []ListItem{}}
	}
	var raw []ghListItem
	if err := json.Unmarshal([]byte(out), &raw); err != nil {
		return List{Available: false, PRs: []ListItem{}}
	}
	more := len(raw) > limit
	if more {
		raw = raw[:limit]
	}
	items := make([]ListItem, 0, len(raw))
	for _, r := range raw {
		items = append(items, ListItem{
			Summary:   toSummary(r.ghSummary),
			Author:    login(r.Author),
			UpdatedAt: r.UpdatedAt,
		})
	}
	return List{Available: true, PRs: items, More: more}
}

func GetDetail(cwd string, number int) DetailResult {
	out, errb, code := runGh(cwd, "pr", "view", strconv.Itoa(number), "--json", detailFields)
	if code != 0 {
		return DetailResult{Error: errText(errb, out)}
	}
	var raw ghDetail
	if err := json.Unmarshal([]byte(out), &raw); err != nil {
		return DetailResult{Error: "Could not read the pull request"}
	}
	d := Detail{
		Summary:        toSummary(raw.ghSummary),
		Body:           raw.Body,
		Author:         login(raw.Author),
		CreatedAt:      raw.CreatedAt,
		UpdatedAt:      raw.UpdatedAt,
		Additions:      raw.Additions,
		Deletions:      raw.Deletions,
		ReviewDecision: strings.ToLower(strings.ReplaceAll(raw.ReviewDecision, "_", "-")),
		Reviewers:      []string{},
		Labels:         []string{},
		CheckList:      toChecks(raw.StatusCheckRollup),
		Comments:       []Comment{},
		Reviews:        []Review{},
		Files:          []File{},
		MergeBlock:     mergeBlock(raw),
		ViewerIsAuthor: raw.ViewerDidAuthor,
	}
	for _, l := range raw.Labels {
		d.Labels = append(d.Labels, l.Name)
	}
	for _, r := range raw.ReviewRequests {
		name := r.Login
		if name == "" {
			name = r.Slug
		}
		if name == "" {
			name = r.Name
		}
		if name != "" {
			d.Reviewers = append(d.Reviewers, name)
		}
	}
	for _, c := range raw.Comments {
		d.Comments = append(d.Comments, Comment{
			ID: c.ID, Author: login(c.Author), Body: c.Body, CreatedAt: c.CreatedAt, URL: c.URL,
		})
	}
	for _, r := range raw.Reviews {
		if r.State == "PENDING" {
			continue
		}
		if r.State == "COMMENTED" && strings.TrimSpace(r.Body) == "" {
			continue
		}
		d.Reviews = append(d.Reviews, Review{
			ID: r.ID, Author: login(r.Author),
			State: strings.ToLower(strings.ReplaceAll(r.State, "_", "-")),
			Body: r.Body, SubmittedAt: r.SubmittedAt,
		})
	}
	for _, f := range raw.Files {
		d.Files = append(d.Files, File{Path: f.Path, Additions: f.Additions, Deletions: f.Deletions})
	}
	return DetailResult{OK: true, PR: &d}
}

func AddComment(cwd string, number int, body string) ActionResult {
	body = strings.TrimSpace(body)
	if body == "" {
		return ActionResult{Error: "empty comment"}
	}
	_, errb, code := runGh(cwd, "pr", "comment", strconv.Itoa(number), "--body", body)
	if code != 0 {
		return ActionResult{Error: errText(errb, "")}
	}
	return ActionResult{OK: true}
}

func Create(cwd string, opts CreateOptions) ActionResult {
	title := strings.TrimSpace(opts.Title)
	if title == "" {
		return ActionResult{Error: "empty title"}
	}
	args := []string{"pr", "create", "--title", title, "--body", opts.Body}
	if base := strings.TrimSpace(opts.Base); base != "" {
		args = append(args, "--base", base)
	}
	if opts.Draft {
		args = append(args, "--draft")
	}
	out, errb, code := runGh(cwd, args...)
	if code != 0 {
		return ActionResult{Error: errText(errb, out)}
	}
	url := strings.TrimSpace(out)
	return ActionResult{OK: true, URL: url}
}

func MarkReady(cwd string, number int) ActionResult {
	_, errb, code := runGh(cwd, "pr", "ready", strconv.Itoa(number))
	if code != 0 {
		return ActionResult{Error: errText(errb, "")}
	}
	return ActionResult{OK: true}
}

func Merge(cwd string, number int, method string) ActionResult {
	flag := "--squash"
	switch method {
	case "merge":
		flag = "--merge"
	case "rebase":
		flag = "--rebase"
	}
	_, errb, code := runGh(cwd, "pr", "merge", strconv.Itoa(number), flag)
	if code != 0 {
		return ActionResult{Error: errText(errb, "")}
	}
	return ActionResult{OK: true}
}

func SubmitReview(cwd string, number int, verdict, body string) ActionResult {
	flag := "--comment"
	switch verdict {
	case "approve":
		flag = "--approve"
	case "request-changes":
		flag = "--request-changes"
	}
	args := []string{"pr", "review", strconv.Itoa(number), flag}
	if strings.TrimSpace(body) != "" {
		args = append(args, "--body", body)
	}
	_, errb, code := runGh(cwd, args...)
	if code != 0 {
		return ActionResult{Error: errText(errb, "")}
	}
	return ActionResult{OK: true}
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
			default:
				status = "pending"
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
		out = append(out, Check{Name: name, Status: status, URL: url})
	}
	return out
}

func rollup(checks []Check) string {
	if len(checks) == 0 {
		return "none"
	}
	for _, c := range checks {
		if c.Status == "failing" {
			return "failing"
		}
	}
	for _, c := range checks {
		if c.Status == "pending" {
			return "pending"
		}
	}
	return "passing"
}

func mergeBlock(pr ghDetail) string {
	if pr.State == "MERGED" {
		return "This pull request is already merged."
	}
	if pr.State == "CLOSED" {
		return "This pull request is closed."
	}
	if pr.IsDraft {
		return "Draft pull requests can’t be merged. Mark it ready for review first."
	}
	if pr.Mergeable == "CONFLICTING" || pr.MergeStateStatus == "DIRTY" {
		return "This branch has conflicts with the base branch."
	}
	switch pr.MergeStateStatus {
	case "CLEAN", "HAS_HOOKS":
		return ""
	case "BEHIND":
		return "This branch is behind the base branch and must be updated first."
	case "BLOCKED":
		if pr.ReviewDecision == "CHANGES_REQUESTED" {
			return "A reviewer requested changes."
		}
		if pr.ReviewDecision == "REVIEW_REQUIRED" {
			return "A required approving review is missing."
		}
		return "Blocked by the repository’s rules."
	case "UNSTABLE":
		if rollup(toChecks(pr.StatusCheckRollup)) == "pending" {
			return "Checks are still running."
		}
		return "Checks are failing."
	default:
		return ""
	}
}

func login(a ghAuthor) string {
	if a.Login == "" {
		return "ghost"
	}
	return a.Login
}

func errText(stderr, stdout string) string {
	s := strings.TrimSpace(stderr)
	if s == "" {
		s = strings.TrimSpace(stdout)
	}
	if s == "" {
		s = "GitHub CLI command failed"
	}
	return s
}

func runGh(cwd string, args ...string) (stdout, stderr string, code int) {
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, "gh", args...)
	cmd.Dir = cwd
	cmd.Env = append(os.Environ(),
		"GH_PROMPT_DISABLED=1",
		"GH_NO_UPDATE_NOTIFIER=1",
		"NO_COLOR=1",
	)
	var out, errb bytes.Buffer
	cmd.Stdout = &out
	cmd.Stderr = &errb
	err := cmd.Run()
	stdout, stderr = out.String(), errb.String()
	if err == nil {
		return stdout, stderr, 0
	}
	if ee, ok := err.(*exec.ExitError); ok {
		return stdout, stderr, ee.ExitCode()
	}
	return stdout, stderr, 1
}
