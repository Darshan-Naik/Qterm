package pullrequest

import (
	"encoding/json"
	"strconv"
	"strings"
)

// ReviewComment is one comment inside a review thread.
type ReviewComment struct {
	ID        string `json:"id"`
	Author    string `json:"author"`
	Body      string `json:"body"`
	CreatedAt string `json:"createdAt"`
	URL       string `json:"url"`
	DiffHunk  string `json:"diffHunk,omitempty"`
}

// ReviewThread is an inline conversation on a PR diff line.
type ReviewThread struct {
	ID       string          `json:"id"`
	Path     string          `json:"path"`
	Line     int             `json:"line"`
	Side     string          `json:"side"` // left | right
	Resolved bool            `json:"resolved"`
	Outdated bool            `json:"outdated"`
	Comments []ReviewComment `json:"comments"`
}

// ThreadsResult is the review-thread list for a PR.
type ThreadsResult struct {
	OK      bool           `json:"ok"`
	Threads []ReviewThread `json:"threads"`
	Error   string         `json:"error,omitempty"`
}

type LineCommentTarget struct {
	CommitID string `json:"commitId"`
	Path     string `json:"path"`
	Line     int    `json:"line"`
	Side     string `json:"side"` // left | right
}

type DiffResult struct {
	OK    bool   `json:"ok"`
	Diff  string `json:"diff"`
	Error string `json:"error,omitempty"`
}

type repoRef struct {
	Owner string
	Name  string
	Host  string
}

func resolveRepo(cwd string) (repoRef, error) {
	out, errb, code := runGh(cwd, "repo", "view", "--json", "nameWithOwner,url")
	if code != 0 {
		return repoRef{}, errString(errText(errb, out))
	}
	var raw struct {
		NameWithOwner string `json:"nameWithOwner"`
		URL           string `json:"url"`
	}
	if err := json.Unmarshal([]byte(out), &raw); err != nil {
		return repoRef{}, err
	}
	parts := strings.SplitN(raw.NameWithOwner, "/", 2)
	if len(parts) != 2 {
		return repoRef{}, errString("could not parse repository")
	}
	host := "github.com"
	if u := raw.URL; strings.Contains(u, "://") {
		rest := strings.SplitN(u, "://", 2)[1]
		if i := strings.Index(rest, "/"); i > 0 {
			host = rest[:i]
		}
	}
	return repoRef{Owner: parts[0], Name: parts[1], Host: host}, nil
}

type errString string

func (e errString) Error() string { return string(e) }

// ListReviewThreads returns inline review conversations for a PR.
func ListReviewThreads(cwd string, number int) ThreadsResult {
	repo, err := resolveRepo(cwd)
	if err != nil {
		return ThreadsResult{Error: err.Error()}
	}
	query := `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      reviewThreads(first: 100) {
        nodes {
          id isResolved isOutdated path line originalLine diffSide
          comments(first: 50) {
            nodes { id body createdAt url diffHunk author { login } }
          }
        }
      }
    }
  }
}`
	vars, _ := json.Marshal(map[string]interface{}{
		"owner": repo.Owner, "name": repo.Name, "number": number,
	})
	args := []string{"api"}
	if repo.Host != "github.com" {
		args = append(args, "--hostname", repo.Host)
	}
	args = append(args, "graphql", "-f", "query="+query, "-f", "variables="+string(vars))
	out, errb, code := runGh(cwd, args...)
	if code != 0 {
		return ThreadsResult{Error: errText(errb, out)}
	}
	var body struct {
		Data struct {
			Repository struct {
				PullRequest struct {
					ReviewThreads struct {
						Nodes []struct {
							ID           string `json:"id"`
							IsResolved   bool   `json:"isResolved"`
							IsOutdated   bool   `json:"isOutdated"`
							Path         string `json:"path"`
							Line         *int   `json:"line"`
							OriginalLine *int   `json:"originalLine"`
							DiffSide     string `json:"diffSide"`
							Comments     struct {
								Nodes []struct {
									ID        string   `json:"id"`
									Body      string   `json:"body"`
									CreatedAt string   `json:"createdAt"`
									URL       string   `json:"url"`
									DiffHunk  string   `json:"diffHunk"`
									Author    ghAuthor `json:"author"`
								} `json:"nodes"`
							} `json:"comments"`
						} `json:"nodes"`
					} `json:"reviewThreads"`
				} `json:"pullRequest"`
			} `json:"repository"`
		} `json:"data"`
		Errors []struct {
			Message string `json:"message"`
		} `json:"errors"`
	}
	if err := json.Unmarshal([]byte(out), &body); err != nil {
		return ThreadsResult{Error: "could not parse review threads"}
	}
	if len(body.Errors) > 0 {
		msgs := make([]string, 0, len(body.Errors))
		for _, e := range body.Errors {
			msgs = append(msgs, e.Message)
		}
		return ThreadsResult{Error: strings.Join(msgs, "\n")}
	}
	threads := make([]ReviewThread, 0)
	for _, n := range body.Data.Repository.PullRequest.ReviewThreads.Nodes {
		line := 0
		if n.Line != nil {
			line = *n.Line
		} else if n.OriginalLine != nil {
			line = *n.OriginalLine
		}
		side := "right"
		if n.DiffSide == "LEFT" {
			side = "left"
		}
		comments := make([]ReviewComment, 0, len(n.Comments.Nodes))
		for _, c := range n.Comments.Nodes {
			comments = append(comments, ReviewComment{
				ID: c.ID, Author: login(c.Author), Body: c.Body,
				CreatedAt: c.CreatedAt, URL: c.URL, DiffHunk: c.DiffHunk,
			})
		}
		threads = append(threads, ReviewThread{
			ID: n.ID, Path: n.Path, Line: line, Side: side,
			Resolved: n.IsResolved, Outdated: n.IsOutdated, Comments: comments,
		})
	}
	return ThreadsResult{OK: true, Threads: threads}
}

// CommentOnLine posts an inline review comment on a PR diff line.
func CommentOnLine(cwd string, number int, target LineCommentTarget, body string) ActionResult {
	body = strings.TrimSpace(body)
	if body == "" {
		return ActionResult{Error: "empty comment"}
	}
	if strings.TrimSpace(target.Path) == "" || target.Line <= 0 || strings.TrimSpace(target.CommitID) == "" {
		return ActionResult{Error: "path, line, and commit are required"}
	}
	repo, err := resolveRepo(cwd)
	if err != nil {
		return ActionResult{Error: err.Error()}
	}
	side := "RIGHT"
	if target.Side == "left" {
		side = "LEFT"
	}
	args := []string{"api"}
	if repo.Host != "github.com" {
		args = append(args, "--hostname", repo.Host)
	}
	args = append(args,
		"repos/"+repo.Owner+"/"+repo.Name+"/pulls/"+strconv.Itoa(number)+"/comments",
		"-f", "body="+body,
		"-f", "commit_id="+target.CommitID,
		"-f", "path="+target.Path,
		"-F", "line="+strconv.Itoa(target.Line),
		"-f", "side="+side,
	)
	_, errb, code := runGh(cwd, args...)
	if code != 0 {
		return ActionResult{Error: errText(errb, "")}
	}
	return ActionResult{OK: true}
}

// GetDiff returns the unified PR diff, optionally filtered to one path.
func GetDiff(cwd string, number int, path string) DiffResult {
	args := []string{"pr", "diff", strconv.Itoa(number), "--color", "never"}
	out, errb, code := runGh(cwd, args...)
	if code != 0 {
		return DiffResult{Error: errText(errb, out)}
	}
	diff := out
	path = strings.TrimSpace(path)
	if path != "" {
		diff = filterDiffPath(out, path)
	}
	return DiffResult{OK: true, Diff: diff}
}

// HeadCommitSHA returns the head OID for a PR (for line comments).
func HeadCommitSHA(cwd string, number int) (string, string) {
	out, errb, code := runGh(cwd, "pr", "view", strconv.Itoa(number), "--json", "headRefOid")
	if code != 0 {
		return "", errText(errb, out)
	}
	var raw struct {
		HeadRefOid string `json:"headRefOid"`
	}
	if err := json.Unmarshal([]byte(out), &raw); err != nil || raw.HeadRefOid == "" {
		return "", "could not read head commit"
	}
	return raw.HeadRefOid, ""
}

func filterDiffPath(diff, want string) string {
	want = strings.TrimPrefix(want, "./")
	var b strings.Builder
	include := false
	for _, line := range strings.Split(diff, "\n") {
		if strings.HasPrefix(line, "diff --git ") {
			include = strings.Contains(line, " a/"+want) || strings.Contains(line, " b/"+want) ||
				strings.HasSuffix(line, "/"+want) || strings.Contains(line, " "+want+" ")
		}
		if include {
			b.WriteString(line)
			b.WriteByte('\n')
		}
	}
	return b.String()
}
