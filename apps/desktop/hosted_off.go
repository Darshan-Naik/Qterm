//go:build !engine

package main

// hosted is true in the build with no window, which runs on a machine the user
// connected and is driven from their own (main_host.go).
const hosted = false
