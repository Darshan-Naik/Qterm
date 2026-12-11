package fsx

type EntryKind string

const (
	KindFile    EntryKind = "file"
	KindDir     EntryKind = "dir"
	KindSymlink EntryKind = "symlink"
)

type DirEntry struct {
	Name    string    `json:"name"`
	Path    string    `json:"path"`
	Kind    EntryKind `json:"kind"`
	Ignored bool      `json:"ignored,omitempty"`
}

type WriteResult struct {
	OK      bool    `json:"ok"`
	Size    int64   `json:"size,omitempty"`
	MtimeMs float64 `json:"mtimeMs,omitempty"`
	Error   string  `json:"error,omitempty"`
}

type MutateResult struct {
	OK    bool   `json:"ok"`
	Path  string `json:"path,omitempty"`
	Error string `json:"error,omitempty"`
}

type SearchMatch struct {
	Path    string `json:"path"`
	Line    int    `json:"line"`
	Column  int    `json:"column"`
	Snippet string `json:"snippet"`
}

// FileRead is a discriminated union encoded as a flat JSON object with Kind.
type FileRead struct {
	Path    string  `json:"path"`
	Kind    string  `json:"kind"` // text | binary | too-large | error
	Size    int64   `json:"size,omitempty"`
	MtimeMs float64 `json:"mtimeMs,omitempty"`
	Content string  `json:"content,omitempty"`
	Error   string  `json:"error,omitempty"`
}

type SearchOptions struct {
	CaseSensitive bool     `json:"caseSensitive"`
	WholeWord     bool     `json:"wholeWord"`
	Include       []string `json:"include"`
	Exclude       []string `json:"exclude"`
}
