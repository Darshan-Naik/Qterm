package main

import (
	"errors"
	"os"
	"path/filepath"
	"sort"
	"strings"
)

// What a host answers about its own computer to the app that drives it.

var errBadPart = errors.New("part of a call is missing")

// HostFolders are the folders in one, to pick from.
type HostFolders struct {
	Path string `json:"path"`
	// Parent is "" at the top.
	Parent  string       `json:"parent,omitempty"`
	Folders []HostFolder `json:"folders"`
}

// HostFolder is a folder to pick.
type HostFolder struct {
	Name string `json:"name"`
	Path string `json:"path"`
	Repo bool   `json:"repo,omitempty"`
}

// maxHostFolders is as many as anyone would look through.
const maxHostFolders = 1000

// HostFolders lists the folders in path, the home folder when it is empty.
func (a *App) HostFolders(path string) (HostFolders, error) {
	home, err := os.UserHomeDir()
	if err != nil {
		return HostFolders{}, err
	}
	switch rest, under := strings.CutPrefix(strings.TrimSpace(path), "~"); {
	case path == "":
		path = home
	case under && (rest == "" || rest[0] == '/'):
		path = filepath.Join(home, rest)
	}
	path = filepath.Clean(path)
	entries, err := os.ReadDir(path)
	if err != nil {
		return HostFolders{}, errors.New("That folder can't be opened.")
	}
	out := HostFolders{Path: path, Folders: []HostFolder{}}
	if up := filepath.Dir(path); up != path {
		out.Parent = up
	}
	for _, e := range entries {
		at := filepath.Join(path, e.Name())
		if strings.HasPrefix(e.Name(), ".") || !isDir(at) {
			continue
		}
		_, err := os.Stat(filepath.Join(at, ".git"))
		out.Folders = append(out.Folders, HostFolder{Name: e.Name(), Path: at, Repo: err == nil})
		if len(out.Folders) == maxHostFolders {
			break
		}
	}
	sort.SliceStable(out.Folders, func(i, j int) bool {
		return strings.ToLower(out.Folders[i].Name) < strings.ToLower(out.Folders[j].Name)
	})
	return out, nil
}

// HostBusy reports whether restarting the host would cut something short: an
// agent at work or stopped on the user, or a command running in a terminal.
func (a *App) HostBusy() bool {
	for _, s := range a.SessionActivity() {
		if s.Busy() || s.Background() {
			return true
		}
	}
	running, err := a.ListBusyTerminals()
	return err != nil || len(running) > 0
}
