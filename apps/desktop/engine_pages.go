//go:build engine && pages

package main

import (
	"embed"
	"io/fs"
)

//go:embed all:frontend/dist
var pages embed.FS

// builtPages is the page, in an engine that is used from a browser.
func builtPages() fs.FS {
	sub, err := fs.Sub(pages, "frontend/dist")
	if err != nil {
		return nil
	}
	return sub
}
