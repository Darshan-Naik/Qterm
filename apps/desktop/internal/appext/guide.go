package appext

import (
	"embed"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
)

// Guide is what agents read before building an extension (app_extension_guide).
//
//go:embed guide.md
var Guide string

// starterFS is an extension with every common part, to copy and cut down.
//
//go:embed all:starter
var starterFS embed.FS

// HostMethod is one call extensions can make, and the grant it needs.
type HostMethod struct {
	Name  string `json:"name"`
	Needs string `json:"needs,omitempty"`
}

// Methods lists the host API by name.
func (h *Host) Methods() []HostMethod {
	out := make([]HostMethod, 0, len(h.methodMap))
	for name, m := range h.methodMap {
		out = append(out, HostMethod{Name: name, Needs: m.needs})
	}
	slices.SortFunc(out, func(a, b HostMethod) int { return strings.Compare(a.Name, b.Name) })
	return out
}

// WriteStarter puts the starter extension on disk, fresh each time, and
// returns its folder.
func WriteStarter(dataDir string) (string, error) {
	dir := filepath.Join(dataDir, "app-extension-starter")
	if err := os.RemoveAll(dir); err != nil {
		return "", err
	}
	src, err := fs.Sub(starterFS, "starter")
	if err != nil {
		return "", err
	}
	return dir, os.CopyFS(dir, src)
}
