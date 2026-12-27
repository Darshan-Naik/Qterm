package main

import (
	"qterm/internal/fsx"
	"qterm/internal/localmedia"
)

// maxMediaAsked is how many files one call looks up.
const maxMediaAsked = 64

// ChatMediaFiles finds the pictures, video and sound a reply or a tool result
// names, relative to the session's folder, and where the page can load each
// from. An entry has no URL when its path isn't such a file (yet).
func (a *App) ChatMediaFiles(sessionID string, paths []string) []localmedia.File {
	if len(paths) > maxMediaAsked {
		paths = paths[:maxMediaAsked]
	}
	cwd := ""
	if meta, ok := a.sessionMeta(sessionID); ok {
		cwd = a.chatCwd(meta)
	}
	out := make([]localmedia.File, len(paths))
	for i, abs := range fsx.ResolveMentioned(cwd, func() string { return a.projectRootOf(cwd) }, paths) {
		if file, ok := a.media.Grant(abs); ok {
			out[i] = file
		}
		out[i].Path = paths[i]
	}
	return out
}
