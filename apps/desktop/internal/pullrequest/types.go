package pullrequest

type Summary struct {
	Number      int    `json:"number"`
	Title       string `json:"title"`
	URL         string `json:"url"`
	State       string `json:"state"`  // open | draft | merged | closed
	Checks      string `json:"checks"` // passing | failing | pending | none
	HeadRefName string `json:"headRefName"`
	BaseRefName string `json:"baseRefName"`
}

// Lookup is the PR for a checked-out branch. Reason says why PRs are unavailable.
type Lookup struct {
	Available bool     `json:"available"`
	PR        *Summary `json:"pr"`
	Reason    string   `json:"reason,omitempty"`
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
	Reason    string     `json:"reason,omitempty"`
}

type Check struct {
	Name   string `json:"name"`
	Status string `json:"status"` // passing | failing | pending | skipped
	URL    string `json:"url"`
	// Set for GitHub Actions jobs, which have logs and can be re-run.
	RunID string `json:"runId,omitempty"`
	JobID string `json:"jobId,omitempty"`
}

type Reaction struct {
	Content       string `json:"content"`
	Count         int    `json:"count"`
	ViewerReacted bool   `json:"viewerReacted"`
}

// Comment is a top-level PR comment or one comment of a review thread.
type Comment struct {
	ID        string     `json:"id"`
	Kind      string     `json:"kind"` // issue | review-comment
	Author    string     `json:"author"`
	Body      string     `json:"body"`
	CreatedAt string     `json:"createdAt"`
	URL       string     `json:"url"`
	CanEdit   bool       `json:"canEdit"`
	CanDelete bool       `json:"canDelete"`
	CanReact  bool       `json:"canReact"`
	Reactions []Reaction `json:"reactions"`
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

// ReviewThread is an inline conversation on a PR diff line.
type ReviewThread struct {
	ID         string    `json:"id"`
	Path       string    `json:"path"`
	Line       int       `json:"line"`
	Side       string    `json:"side"` // left | right
	Resolved   bool      `json:"resolved"`
	Outdated   bool      `json:"outdated"`
	CanResolve bool      `json:"canResolve"`
	CanReply   bool      `json:"canReply"`
	DiffHunk   string    `json:"diffHunk"`
	Comments   []Comment `json:"comments"`
}

type Detail struct {
	Summary
	Body                string         `json:"body"`
	Author              string         `json:"author"`
	CreatedAt           string         `json:"createdAt"`
	UpdatedAt           string         `json:"updatedAt"`
	Additions           int            `json:"additions"`
	Deletions           int            `json:"deletions"`
	ReviewDecision      string         `json:"reviewDecision"`
	Reviewers           []string       `json:"reviewers"`
	Labels              []string       `json:"labels"`
	CheckList           []Check        `json:"checkList"`
	Comments            []Comment      `json:"comments"`
	Reviews             []Review       `json:"reviews"`
	Threads             []ReviewThread `json:"threads"`
	Files               []File         `json:"files"`
	HeadOid             string         `json:"headOid"`
	BaseOid             string         `json:"baseOid"`
	MergeBlock          string         `json:"mergeBlockReason"`
	MergeMethods        []string       `json:"mergeMethods"`
	DefaultMethod       string         `json:"defaultMergeMethod"`
	ViewerIsAuthor      bool           `json:"viewerIsAuthor"`
	ViewerLogin         string         `json:"viewerLogin"`
	CanMerge            bool           `json:"canMerge"`
	BehindBase          bool           `json:"behindBase"`
	CanUpdate           bool           `json:"canUpdateBranch"`
	AutoMergeAllowed    bool           `json:"autoMergeAllowed"`
	AutoMergeMethod     string         `json:"autoMergeMethod"` // set while auto-merge is on
	DeleteBranchDefault bool           `json:"deleteBranchDefault"`
	CrossRepository     bool           `json:"crossRepository"`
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
	// Note is a non-fatal follow-up (e.g. the branch could not be deleted).
	Note string `json:"note,omitempty"`
}

type CreateOptions struct {
	Title string `json:"title"`
	Body  string `json:"body"`
	Base  string `json:"base"`
	Draft bool   `json:"draft"`
}

// CreateDefaults prefills the new-PR form from the checked-out branch.
type CreateDefaults struct {
	OK          bool     `json:"ok"`
	Error       string   `json:"error,omitempty"`
	Branch      string   `json:"branch"`
	HasUpstream bool     `json:"hasUpstream"`
	Bases       []string `json:"bases"`
	Base        string   `json:"base"`
	Title       string   `json:"title"`
	Body        string   `json:"body"`
	Commits     int      `json:"commits"`
}

type MergeOptions struct {
	Method       string `json:"method"` // merge | squash | rebase
	HeadOid      string `json:"headOid"`
	DeleteBranch bool   `json:"deleteBranch"`
	Auto         bool   `json:"auto"`
}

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

type CheckLogResult struct {
	OK    bool   `json:"ok"`
	Log   string `json:"log"`
	Error string `json:"error,omitempty"`
}

type BriefResult struct {
	OK    bool   `json:"ok"`
	Text  string `json:"text"`
	Count int    `json:"count"`
	Error string `json:"error,omitempty"`
}
