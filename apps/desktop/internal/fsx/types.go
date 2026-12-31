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
	// Version is what the file holds now (VersionOf).
	Version string `json:"version,omitempty"`
	// Reason is set when someone else got there first and nothing was written:
	// changed | missing.
	Reason string `json:"reason,omitempty"`
	Error  string `json:"error,omitempty"`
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
	// Version is what a save made from this read says it was made from.
	Version string `json:"version,omitempty"`
	// Missing: there is no such file, rather than one that can't be read.
	Missing bool   `json:"missing,omitempty"`
	Error   string `json:"error,omitempty"`
}

type SearchOptions struct {
	CaseSensitive bool     `json:"caseSensitive"`
	WholeWord     bool     `json:"wholeWord"`
	Include       []string `json:"include"`
	Exclude       []string `json:"exclude"`
}

// VersionedFiles carries a monotonically increasing version per project.
// When the caller's known version still matches, Files is nil (unchanged) so
// nothing is re-serialized or re-indexed downstream.
type VersionedFiles struct {
	Version uint64   `json:"version"`
	Files   []string `json:"files"` // nil means unchanged
}
