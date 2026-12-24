//go:build !darwin

package git

func cloneFile(src, dst string) bool { return false }
