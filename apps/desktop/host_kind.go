package main

import "runtime"

// What kind of computer this is, as hosts are named by.
const (
	hostOS   = runtime.GOOS
	hostArch = runtime.GOARCH
)
