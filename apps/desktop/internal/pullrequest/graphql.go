package pullrequest

import (
	"encoding/json"
	"errors"
	"strconv"
	"strings"
)

type repoRef struct {
	Owner string
	Name  string
	Host  string
}

// repo is the GitHub repository cwd points at, cached per folder.
func (s *Service) repo(cwd string) (repoRef, error) {
	type answer struct {
		ref repoRef
		err string
	}
	v := s.cache.do("repo|"+cwd, ttlRepo, false, func() (any, bool) {
		r := s.gh(cwd, "repo", "view", "--json", "nameWithOwner,url")
		if r.Code != 0 {
			return answer{err: errText(r)}, false
		}
		ref, err := parseRepo(r.Stdout)
		if err != nil {
			return answer{err: err.Error()}, false
		}
		return answer{ref: ref}, true
	}).(answer)
	if v.err != "" {
		return repoRef{}, errors.New(v.err)
	}
	return v.ref, nil
}

func parseRepo(stdout string) (repoRef, error) {
	var raw struct {
		NameWithOwner string `json:"nameWithOwner"`
		URL           string `json:"url"`
	}
	if err := json.Unmarshal([]byte(stdout), &raw); err != nil {
		return repoRef{}, errors.New("Could not read the repository.")
	}
	parts := strings.SplitN(raw.NameWithOwner, "/", 2)
	if len(parts) != 2 {
		return repoRef{}, errors.New("Could not read the repository.")
	}
	host := "github.com"
	if _, rest, ok := strings.Cut(raw.URL, "://"); ok {
		if i := strings.Index(rest, "/"); i > 0 {
			host = rest[:i]
		}
	}
	return repoRef{Owner: parts[0], Name: parts[1], Host: host}, nil
}

// api runs `gh api`, adding --hostname for enterprise hosts.
func (s *Service) api(cwd string, repo repoRef, args ...string) Result {
	a := []string{"api"}
	if repo.Host != "" && repo.Host != "github.com" {
		a = append(a, "--hostname", repo.Host)
	}
	return s.gh(cwd, append(a, args...)...)
}

// graphql sends strings with -f (raw, so typed bodies stay as written) and
// numbers with -F.
func (s *Service) graphql(cwd string, repo repoRef, query string, strs map[string]string, nums map[string]int) Result {
	args := []string{"graphql", "-f", "query=" + query}
	for k, v := range strs {
		args = append(args, "-f", k+"="+v)
	}
	for k, v := range nums {
		args = append(args, "-F", k+"="+strconv.Itoa(v))
	}
	return s.api(cwd, repo, args...)
}

// graphqlAction treats errors in the body (exit 0 or not) as failures.
func graphqlAction(r Result) ActionResult {
	var body struct {
		Errors []struct {
			Message string `json:"message"`
		} `json:"errors"`
	}
	_ = json.Unmarshal([]byte(r.Stdout), &body)
	if len(body.Errors) > 0 {
		msgs := make([]string, 0, len(body.Errors))
		for _, e := range body.Errors {
			msgs = append(msgs, e.Message)
		}
		return ActionResult{Error: strings.Join(msgs, "\n")}
	}
	if r.Code != 0 {
		return ActionResult{Error: errText(r)}
	}
	return ActionResult{OK: true}
}

const commentExtraFields = `viewerCanUpdate viewerCanDelete viewerCanReact
  reactionGroups { content viewerHasReacted reactors { totalCount } }`

// extrasQuery is retried without the comment extras: an older GitHub
// Enterprise that lacks one would otherwise fail threads and settings too.
func extrasQuery(commentExtras string) string {
	return `query($owner: String!, $name: String!, $number: Int!) {
  viewer { login }
  repository(owner: $owner, name: $name) {
    viewerPermission mergeCommitAllowed squashMergeAllowed rebaseMergeAllowed
    autoMergeAllowed deleteBranchOnMerge viewerDefaultMergeMethod
    pullRequest(number: $number) {
      viewerDidAuthor viewerCanUpdateBranch isCrossRepository
      autoMergeRequest { mergeMethod }
      reviewThreads(first: 100) {
        nodes {
          id isResolved isOutdated path line originalLine diffSide
          viewerCanResolve viewerCanUnresolve viewerCanReply
          comments(first: 100) {
            nodes { id body createdAt url diffHunk author { login } ` + commentExtras + ` }
          }
        }
      }
      comments(first: 100) { nodes { id ` + commentExtras + ` } }
    }
  }
}`
}

type ghReactionGroup struct {
	Content          string `json:"content"`
	ViewerHasReacted bool   `json:"viewerHasReacted"`
	Reactors         struct {
		TotalCount int `json:"totalCount"`
	} `json:"reactors"`
}

type ghCommentExtras struct {
	ViewerCanUpdate bool              `json:"viewerCanUpdate"`
	ViewerCanDelete bool              `json:"viewerCanDelete"`
	ViewerCanReact  bool              `json:"viewerCanReact"`
	ReactionGroups  []ghReactionGroup `json:"reactionGroups"`
}

type ghThread struct {
	ID                 string `json:"id"`
	IsResolved         bool   `json:"isResolved"`
	IsOutdated         bool   `json:"isOutdated"`
	Path               string `json:"path"`
	Line               *int   `json:"line"`
	OriginalLine       *int   `json:"originalLine"`
	DiffSide           string `json:"diffSide"`
	ViewerCanResolve   bool   `json:"viewerCanResolve"`
	ViewerCanUnresolve bool   `json:"viewerCanUnresolve"`
	ViewerCanReply     bool   `json:"viewerCanReply"`
	Comments           struct {
		Nodes []struct {
			ghCommentExtras
			ID        string   `json:"id"`
			Body      string   `json:"body"`
			CreatedAt string   `json:"createdAt"`
			URL       string   `json:"url"`
			DiffHunk  string   `json:"diffHunk"`
			Author    ghAuthor `json:"author"`
		} `json:"nodes"`
	} `json:"comments"`
}

type ghExtrasRepo struct {
	ViewerPermission         string `json:"viewerPermission"`
	MergeCommitAllowed       bool   `json:"mergeCommitAllowed"`
	SquashMergeAllowed       bool   `json:"squashMergeAllowed"`
	RebaseMergeAllowed       bool   `json:"rebaseMergeAllowed"`
	AutoMergeAllowed         bool   `json:"autoMergeAllowed"`
	DeleteBranchOnMerge      bool   `json:"deleteBranchOnMerge"`
	ViewerDefaultMergeMethod string `json:"viewerDefaultMergeMethod"`
	PullRequest              *struct {
		ViewerDidAuthor       bool `json:"viewerDidAuthor"`
		ViewerCanUpdateBranch bool `json:"viewerCanUpdateBranch"`
		IsCrossRepository     bool `json:"isCrossRepository"`
		AutoMergeRequest      *struct {
			MergeMethod string `json:"mergeMethod"`
		} `json:"autoMergeRequest"`
		ReviewThreads struct {
			Nodes []ghThread `json:"nodes"`
		} `json:"reviewThreads"`
		Comments struct {
			Nodes []struct {
				ghCommentExtras
				ID string `json:"id"`
			} `json:"nodes"`
		} `json:"comments"`
	} `json:"pullRequest"`
}

type ghExtras struct {
	Data struct {
		Viewer struct {
			Login string `json:"login"`
		} `json:"viewer"`
		Repository *ghExtrasRepo `json:"repository"`
	} `json:"data"`
}

func (s *Service) readExtras(cwd string, repo repoRef, number int) *ghExtras {
	for _, fields := range []string{commentExtraFields, ""} {
		r := s.graphql(cwd, repo, extrasQuery(fields),
			map[string]string{"owner": repo.Owner, "name": repo.Name},
			map[string]int{"number": number})
		if x := parseExtras(r); x != nil {
			return x
		}
	}
	return nil
}

func parseExtras(r Result) *ghExtras {
	if r.Code != 0 {
		return nil
	}
	var x ghExtras
	if json.Unmarshal([]byte(r.Stdout), &x) != nil || x.Data.Repository == nil {
		return nil
	}
	return &x
}

var reactionContents = map[string]bool{
	"THUMBS_UP": true, "THUMBS_DOWN": true, "LAUGH": true, "HOORAY": true,
	"CONFUSED": true, "HEART": true, "ROCKET": true, "EYES": true,
}

func applyExtras(c *Comment, x ghCommentExtras) {
	c.CanEdit, c.CanDelete, c.CanReact = x.ViewerCanUpdate, x.ViewerCanDelete, x.ViewerCanReact
	c.Reactions = []Reaction{}
	for _, g := range x.ReactionGroups {
		if reactionContents[g.Content] && g.Reactors.TotalCount > 0 {
			c.Reactions = append(c.Reactions, Reaction{
				Content: g.Content, Count: g.Reactors.TotalCount, ViewerReacted: g.ViewerHasReacted,
			})
		}
	}
}

func toThreads(nodes []ghThread) []ReviewThread {
	out := make([]ReviewThread, 0, len(nodes))
	for _, n := range nodes {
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
		t := ReviewThread{
			ID: n.ID, Path: n.Path, Line: line, Side: side,
			Resolved: n.IsResolved, Outdated: n.IsOutdated,
			CanResolve: n.ViewerCanResolve, CanReply: n.ViewerCanReply,
			Comments: []Comment{},
		}
		if n.IsResolved {
			t.CanResolve = n.ViewerCanUnresolve
		}
		for i, c := range n.Comments.Nodes {
			if i == 0 {
				t.DiffHunk = c.DiffHunk
			}
			cm := Comment{
				ID: c.ID, Kind: "review-comment", Author: login(c.Author), Body: c.Body,
				CreatedAt: c.CreatedAt, URL: c.URL,
			}
			applyExtras(&cm, c.ghCommentExtras)
			t.Comments = append(t.Comments, cm)
		}
		out = append(out, t)
	}
	return out
}
