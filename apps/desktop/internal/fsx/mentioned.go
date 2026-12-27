package fsx

import (
	"path/filepath"
	"strings"
)

// ResolveMentioned is ResolveExisting for paths an agent wrote in a reply. An
// agent often names a file from the folder it has been talking about, or by its
// name alone, so a path that isn't there as written is looked for among the
// files under the folder rootOf names, and taken when exactly one of them ends
// with it. "" leaves it at the paths as written.
func ResolveMentioned(cwd string, rootOf func() string, paths []string) []string {
	out := ResolveExisting(cwd, paths)
	// By the file's name, so each file is compared to few of them.
	tails := map[string][]int{}
	for i, raw := range paths {
		if i >= maxResolve || out[i] != "" || !isTail(raw) {
			continue
		}
		name := raw[strings.LastIndexByte(raw, '/')+1:]
		tails[name] = append(tails[name], i)
	}
	if len(tails) == 0 {
		return out
	}
	root := rootOf()
	if root == "" {
		return out
	}
	found := map[int]int{}
	for _, file := range ListFiles(root) {
		for _, i := range tails[file[strings.LastIndexByte(file, '/')+1:]] {
			tail := strings.TrimPrefix(paths[i], "./")
			if file != tail && !strings.HasSuffix(file, "/"+tail) {
				continue
			}
			found[i]++
			out[i] = filepath.Join(root, filepath.FromSlash(file))
		}
	}
	for i, n := range found {
		// Several it could be: not one of them.
		if n > 1 {
			out[i] = ""
		}
	}
	return out
}

// isTail reports whether a path can be the end of another: a plain relative one.
func isTail(path string) bool {
	return path != "" && !strings.HasPrefix(path, "/") && !strings.HasPrefix(path, "~") &&
		!strings.Contains(path, "..") && !strings.HasSuffix(path, "/")
}
