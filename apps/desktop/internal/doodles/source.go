package doodles

import (
	"context"
	"os"
	"path/filepath"

	"qterm/internal/repofiles"
)

// source is where doodles are read from.
type source interface {
	// list is every file in the folder, with what tells its content apart.
	list(ctx context.Context) (map[string]string, error)
	read(ctx context.Context, name, sha string) ([]byte, error)
}

// repoSource is the folder on the repo's default branch.
type repoSource struct{ repo *repofiles.Client }

func (r repoSource) list(ctx context.Context) (map[string]string, error) {
	entries, err := r.repo.List(ctx, folder, false, "read the doodles")
	if err != nil {
		return nil, err
	}
	files := map[string]string{}
	for _, e := range entries {
		if e.IsFile() {
			files[e.Path] = e.Sha
		}
	}
	return files, nil
}

func (r repoSource) read(ctx context.Context, name, sha string) ([]byte, error) {
	return r.repo.Read(ctx, folder+"/"+name, sha, MaxPageBytes, "download a doodle")
}

// diskSource is a folder on this Mac: a working tree's, published or not.
type diskSource string

func (d diskSource) list(context.Context) (map[string]string, error) {
	entries, err := os.ReadDir(string(d))
	if err != nil {
		return nil, err
	}
	files := map[string]string{}
	for _, e := range entries {
		if !e.Type().IsRegular() {
			continue
		}
		data, err := os.ReadFile(filepath.Join(string(d), e.Name()))
		if err != nil {
			return nil, err
		}
		files[e.Name()] = repofiles.BlobSha(data)
	}
	return files, nil
}

func (d diskSource) read(_ context.Context, name, _ string) ([]byte, error) {
	return os.ReadFile(filepath.Join(string(d), name))
}

// DirAbove is the doodles folder of the checkout of this repo that path is in,
// or "" when it isn't in one.
func DirAbove(path string) string {
	if path == "" {
		return ""
	}
	for dir := filepath.Clean(path); ; dir = filepath.Dir(dir) {
		found := filepath.Join(dir, filepath.FromSlash(folder))
		if _, err := os.Stat(filepath.Join(found, guideFile)); err == nil {
			return found
		}
		if dir == filepath.Dir(dir) {
			return ""
		}
	}
}
