package git

import "golang.org/x/sys/unix"

// cloneFile copies src without duplicating its data, where the disk can. A
// folder like node_modules then costs next to nothing to copy.
func cloneFile(src, dst string) bool {
	return unix.Clonefile(src, dst, unix.CLONE_NOFOLLOW) == nil
}
