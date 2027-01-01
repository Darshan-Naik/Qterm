package core

import (
	"context"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"qterm/internal/fsx"
)

// AccountKeeper is implemented by adapters whose CLI can be signed in to more
// than one account at once. It can where the CLI reads everything from a folder
// it can be told: each further account is a folder of its own.
type AccountKeeper interface {
	Accounts() AccountHome
}

// AccountHome is how one agent's CLI keeps an account in a folder.
type AccountHome struct {
	// Own is the folder the CLI uses when told nothing: the user's usual login.
	Own string
	// Env has the CLI use dir instead. What would have it sign in some other
	// way, an API key in the shell say, is taken out.
	Env func(dir string) EnvChange
	// Shared are the names in Own every account works with: settings, skills,
	// conversations. A trailing slash is a folder, shared once the user has one.
	// Only what is listed is shared, so a file that turns out to belong to the
	// login never is.
	Shared []string
	// Made are the shared folders the CLI fills by itself, and would otherwise
	// start anew in each account.
	Made []string
	// Sync brings over what the user set up that sits in one file with the
	// login, and so can't be shared. Nil when there is none.
	Sync func(dir string) error
	// Login asks the CLI who is signed in in dir; "" is Own.
	Login func(ctx context.Context, dir string) (AccountLogin, error)
}

// AccountLogin is who an account folder is signed in as.
type AccountLogin struct {
	SignedIn bool
	Email    string
	// Org is the workspace, where the account is in more than one.
	Org  string
	Plan string
}

// AccountsOf returns how an adapter keeps accounts, and whether it can keep more
// than one.
func AccountsOf(a Adapter) (AccountHome, bool) {
	if k, ok := a.(AccountKeeper); ok && k != nil {
		return k.Accounts(), true
	}
	return AccountHome{}, false
}

// Prepare makes dir ready for the CLI to run from. It is cheap and is done
// before every start: a CLI may have replaced a link with a file of its own, and
// what the user set up may have changed since.
func (h AccountHome) Prepare(dir string) error {
	if dir == "" || dir == h.Own {
		return errors.New("not an account's own folder")
	}
	// It will hold a login.
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	for _, name := range h.Made {
		if err := os.MkdirAll(filepath.Join(h.Own, name), 0o700); err != nil {
			return err
		}
	}
	for _, name := range slices.Concat(h.Made, h.Shared) {
		if err := h.share(dir, name); err != nil {
			return err
		}
	}
	if h.Sync == nil {
		return nil
	}
	return h.Sync(dir)
}

func (h AccountHome) share(dir, name string) error {
	name, isDir := strings.CutSuffix(name, "/")
	own, link := filepath.Join(h.Own, name), filepath.Join(dir, name)
	st, err := os.Lstat(link)
	switch {
	case errors.Is(err, fs.ErrNotExist):
	case err != nil:
		return err
	case st.Mode()&fs.ModeSymlink != 0:
		if to, err := os.Readlink(link); err == nil && to == own {
			return nil
		}
		if err := os.Remove(link); err != nil {
			return err
		}
	case st.IsDir():
		if kept, err := takeBackDir(link, own); err != nil || kept {
			return err
		}
	default:
		if err := takeBackFile(link, own, st.ModTime()); err != nil {
			return err
		}
	}
	// A folder can't be made by way of a link that leads nowhere; a file can.
	if _, err := os.Stat(own); isDir && err != nil {
		return nil
	}
	return os.Symlink(own, link)
}

// olderSuffix is what is left of the older of two files when a CLI had put one
// of its own in a link's place.
const olderSuffix = ".older"

// takeBackFile moves a file a CLI wrote in a link's place to where it is shared
// from. It was written from what was shared, so the newer of the two is right;
// the other is kept beside the account's.
func takeBackFile(path, own string, at time.Time) error {
	// Theirs may be a link of the user's own, to a folder of dotfiles say.
	if real, err := filepath.EvalSymlinks(own); err == nil {
		own = real
	}
	st, err := os.Stat(own)
	switch {
	case errors.Is(err, fs.ErrNotExist):
		if err := os.MkdirAll(filepath.Dir(own), 0o700); err != nil {
			return err
		}
	case err != nil:
		return err
	case st.ModTime().After(at):
		return os.Rename(path, path+olderSuffix)
	default:
		if err := copyFile(own, path+olderSuffix, 0o600); err != nil {
			return err
		}
	}
	mode := fs.FileMode(0o600)
	if st != nil {
		mode = st.Mode().Perm()
	}
	if err := copyFile(path, own, mode); err != nil {
		return err
	}
	return os.Remove(path)
}

func copyFile(from, to string, mode fs.FileMode) error {
	b, err := os.ReadFile(from)
	if err != nil {
		return err
	}
	return fsx.WriteFileAtomic(to, b, mode)
}

// takeBackDir does the same for a folder, entry by entry. kept: it has something
// the shared one has too, so it stays as it is rather than lose either.
func takeBackDir(path, own string) (kept bool, err error) {
	entries, err := os.ReadDir(path)
	if err != nil {
		return false, err
	}
	if len(entries) > 0 {
		if err := os.MkdirAll(own, 0o700); err != nil {
			return false, err
		}
	}
	for _, e := range entries {
		to := filepath.Join(own, e.Name())
		if _, err := os.Lstat(to); err == nil {
			kept = true
			continue
		}
		if err := os.Rename(filepath.Join(path, e.Name()), to); err != nil {
			return false, err
		}
	}
	if kept {
		return true, nil
	}
	return false, os.Remove(path)
}
