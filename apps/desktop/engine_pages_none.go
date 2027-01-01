//go:build engine && !pages

package main

import "io/fs"

// builtPages: an engine put on a machine has no page, which the app that drives
// it brings. That keeps what is sent there small.
func builtPages() fs.FS { return nil }
