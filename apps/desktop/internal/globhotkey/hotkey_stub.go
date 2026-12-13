//go:build !darwin

package globhotkey

import "qterm/internal/config"

func registerNamed(string, config.KeyChord, Handler) error { return nil }
func unregisterNamed(string)                               {}
func unregisterAll()                                       {}
