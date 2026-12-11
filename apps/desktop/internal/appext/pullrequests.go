package appext

import (
	"bytes"
	"context"
	"encoding/json"
	"os/exec"
	"strconv"
	"strings"
	"time"
)

const prJSONFields = "number,title,url,state,isDraft,headRefName,baseRefName,author,updatedAt"

func runGH(dir string, args ...string) ([]byte, error) {
	bin, err := exec.LookPath("gh")
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, bin, args...)
	cmd.Dir = dir
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		return nil, err
	}
	return stdout.Bytes(), nil
}

// ListPullRequests runs `gh pr list` for a project path. available=false when gh is missing or fails.
func ListPullRequests(projectPath, query, state string) PullRequestList {
	if state != "closed" {
		state = "open"
	}
	args := []string{"pr", "list", "--state", state, "--limit", "21", "--json", prJSONFields}
	q := strings.TrimSpace(query)
	if q != "" {
		args = append(args, "--search", q+" in:title")
	}
	out, err := runGH(projectPath, args...)
	if err != nil {
		return PullRequestList{Available: false, PRs: []PullRequest{}}
	}
	prs := parsePRList(out)
	more := len(prs) > 20
	if more {
		prs = prs[:20]
	}
	return PullRequestList{Available: true, PRs: prs, More: more}
}

// PullRequestForBranch runs `gh pr view` for the checked-out branch.
func PullRequestForBranch(projectPath string) (available bool, pr *PullRequest) {
	if _, err := exec.LookPath("gh"); err != nil {
		return false, nil
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, "gh", "pr", "view", "--json", prJSONFields)
	cmd.Dir = projectPath
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		combined := strings.ToLower(stderr.String() + stdout.String())
		if strings.Contains(combined, "no pull requests found") {
			return true, nil
		}
		return false, nil
	}
	var row map[string]any
	if json.Unmarshal(stdout.Bytes(), &row) != nil {
		return false, nil
	}
	mapped := mapPR(row)
	return true, &mapped
}

// ViewPullRequest loads one PR by number.
func ViewPullRequest(projectPath string, number int) *PullRequest {
	out, err := runGH(projectPath, "pr", "view", strconv.Itoa(number), "--json", prJSONFields)
	if err != nil {
		return nil
	}
	var row map[string]any
	if json.Unmarshal(out, &row) != nil {
		return nil
	}
	mapped := mapPR(row)
	return &mapped
}

func parsePRList(raw []byte) []PullRequest {
	var rows []map[string]any
	if json.Unmarshal(raw, &rows) != nil {
		return []PullRequest{}
	}
	out := make([]PullRequest, 0, len(rows))
	for _, row := range rows {
		out = append(out, mapPR(row))
	}
	return out
}

func mapPR(row map[string]any) PullRequest {
	pr := PullRequest{
		Title:       asStringAny(row["title"]),
		URL:         asStringAny(row["url"]),
		HeadRefName: asStringAny(row["headRefName"]),
		BaseRefName: asStringAny(row["baseRefName"]),
		UpdatedAt:   asStringAny(row["updatedAt"]),
		IsDraft:     row["isDraft"] == true,
	}
	switch n := row["number"].(type) {
	case float64:
		pr.Number = int(n)
	case int:
		pr.Number = n
	}
	if author, ok := row["author"].(map[string]any); ok {
		pr.Author = asStringAny(author["login"])
	} else {
		pr.Author = asStringAny(row["author"])
	}
	state := strings.ToLower(asStringAny(row["state"]))
	switch {
	case pr.IsDraft:
		pr.State = "draft"
	case state == "merged":
		pr.State = "merged"
	case state == "closed":
		pr.State = "closed"
	default:
		pr.State = "open"
	}
	return pr
}

func asStringAny(v any) string {
	s, _ := v.(string)
	return s
}
