package main

import (
	"fmt"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"
)

// What each window holds that was typed and not saved, as it last said (only its
// own page knows), and settling that before the app, a project or a worktree
// goes away. Tabs ask for themselves (frontend lib/askUnsaved.ts).

// UnsavedFile is text that belongs somewhere on disk and isn't there yet.
type UnsavedFile struct {
	// Key is the file's absolute path, or a name of its own for other text.
	Key string `json:"key"`
	// Path is where it is, as the user knows it.
	Path string `json:"path"`
}

// What to do with unsaved text. Auto is nobody asked: only what auto save covers
// and is safe to write is written, and nothing while auto save is off.
const (
	unsavedAuto    = "auto"
	unsavedSave    = "save"
	unsavedDiscard = "discard"
	unsavedCancel  = "cancel"
)

// unsavedAnswerWait is how long a page has to answer before it is taken to have
// stopped working. Swapped by tests.
var unsavedAnswerWait = 10 * time.Second

const unsavedNamesShown = 8

type unsavedWork struct {
	mu      sync.Mutex
	windows map[string][]UnsavedFile // window → its files, none when it only holds drafts
	asked   int
	waiting map[int]chan []string
	// settling: one question at a time. Asking to quit again while it is up
	// changes nothing.
	settling bool
	// ask is swapped by tests.
	ask func(files []UnsavedFile) string
	// tell passes a window its orders; swapped by tests.
	tell func(order unsavedOrder)
}

// unsavedOrder is "unsaved:apply": every page hears it, the one it names acts.
type unsavedOrder struct {
	ID     int      `json:"id"`
	Window string   `json:"window"`
	Keys   []string `json:"keys"`
	Action string   `json:"action"`
}

func (u *unsavedWork) any() bool {
	u.mu.Lock()
	defer u.mu.Unlock()
	return len(u.windows) > 0
}

// byWindow is the files each window holds, those match picks.
func (u *unsavedWork) byWindow(match func(UnsavedFile) bool) map[string][]UnsavedFile {
	u.mu.Lock()
	defer u.mu.Unlock()
	out := map[string][]UnsavedFile{}
	for window, files := range u.windows {
		for _, f := range files {
			if match(f) {
				out[window] = append(out[window], f)
			}
		}
	}
	return out
}

// files lists them once each: a file can be open in two windows.
func (u *unsavedWork) files(match func(UnsavedFile) bool) []UnsavedFile {
	out := []UnsavedFile{}
	for _, files := range u.byWindow(match) {
		for _, f := range files {
			if !slices.Contains(out, f) {
				out = append(out, f)
			}
		}
	}
	slices.SortFunc(out, func(a, b UnsavedFile) int { return strings.Compare(a.Path, b.Path) })
	return out
}

func anyFile(UnsavedFile) bool { return true }

// SetUnsavedWork is a window saying whether it holds text that was typed but not
// saved or sent, and which files some of it belongs in.
func (a *App) SetUnsavedWork(window string, held bool, files []UnsavedFile) {
	u := &a.unsaved
	u.mu.Lock()
	defer u.mu.Unlock()
	if !held {
		delete(u.windows, window)
		return
	}
	if u.windows == nil {
		u.windows = map[string][]UnsavedFile{}
	}
	u.windows[window] = files
}

func (a *App) hasUnsavedFiles() bool { return len(a.unsaved.files(anyFile)) > 0 }

// UnsavedIn lists the unsaved files in these folders, whichever window has them.
func (a *App) UnsavedIn(folders []string) []UnsavedFile {
	return a.unsaved.files(func(f UnsavedFile) bool {
		return slices.ContainsFunc(folders, func(dir string) bool {
			return dir != "" && (isUnder(dir, f.Key) || isUnder(realPath(dir), f.Key))
		})
	})
}

func isUnder(dir, path string) bool {
	return strings.HasPrefix(path, strings.TrimSuffix(filepath.Clean(dir), "/")+"/")
}

// ApplyUnsaved saves or drops files in every window that has them, and returns
// the keys that still hold unsaved text.
func (a *App) ApplyUnsaved(keys []string, action string) []string {
	held := a.unsaved.byWindow(func(f UnsavedFile) bool { return slices.Contains(keys, f.Key) })
	left := make(chan []string, len(held))
	for window, files := range held {
		own := make([]string, len(files))
		for i, f := range files {
			own[i] = f.Key
		}
		go func() { left <- a.applyUnsavedIn(window, own, action) }()
	}
	out := []string{}
	for range held {
		for _, key := range <-left {
			if !slices.Contains(out, key) {
				out = append(out, key)
			}
		}
	}
	return out
}

func (a *App) applyUnsavedIn(window string, keys []string, action string) []string {
	u := &a.unsaved
	answer := make(chan []string, 1)
	u.mu.Lock()
	u.asked++
	order := unsavedOrder{ID: u.asked, Window: window, Keys: keys, Action: action}
	if u.waiting == nil {
		u.waiting = map[int]chan []string{}
	}
	u.waiting[order.ID] = answer
	tell := u.tell
	u.mu.Unlock()
	if tell == nil {
		tell = func(order unsavedOrder) { a.emit("unsaved:apply", order) }
	}
	tell(order)
	select {
	case left := <-answer:
		return left
	case <-time.After(unsavedAnswerWait):
	}
	u.mu.Lock()
	defer u.mu.Unlock()
	delete(u.waiting, order.ID)
	if action == unsavedDiscard {
		// The user has said yes: a page that no longer answers can't hold it up.
		delete(u.windows, window)
		return nil
	}
	return keys
}

// UnsavedApplied is a window's answer to "unsaved:apply": what is still unsaved.
func (a *App) UnsavedApplied(id int, left []string) {
	u := &a.unsaved
	u.mu.Lock()
	answer := u.waiting[id]
	delete(u.waiting, id)
	u.mu.Unlock()
	if answer != nil {
		answer <- left
	}
}

// settleUnsaved is whether the app may go: true once nothing is unsaved or the
// user let it go, false when they stay or a save didn't go through. It waits for
// the user, so never on the main thread.
func (a *App) settleUnsaved() bool {
	u := &a.unsaved
	u.mu.Lock()
	if u.settling {
		u.mu.Unlock()
		return false
	}
	u.settling = true
	ask := u.ask
	u.mu.Unlock()
	defer func() {
		u.mu.Lock()
		u.settling = false
		u.mu.Unlock()
	}()
	left := a.leftAfterAutoSave(u.files(anyFile))
	if len(left) == 0 {
		return true
	}
	if ask == nil {
		ask = a.askUnsaved
	}
	answer := ask(left)
	if answer != unsavedSave && answer != unsavedDiscard {
		return false
	}
	return len(a.ApplyUnsaved(keysOf(left), answer)) == 0 || answer == unsavedDiscard
}

func (a *App) leftAfterAutoSave(files []UnsavedFile) []UnsavedFile {
	if len(files) == 0 {
		return files
	}
	left := a.ApplyUnsaved(keysOf(files), unsavedAuto)
	return slices.DeleteFunc(files, func(f UnsavedFile) bool { return !slices.Contains(left, f.Key) })
}

func keysOf(files []UnsavedFile) []string {
	keys := make([]string, len(files))
	for i, f := range files {
		keys[i] = f.Key
	}
	return keys
}

// unsavedInTheWay is for what an agent asks to have removed: what to tell it, or
// "". It isn't to answer for the user, so what auto save can't write is a no.
func (a *App) unsavedInTheWay(folders ...string) string {
	left := a.leftAfterAutoSave(a.UnsavedIn(folders))
	if len(left) == 0 {
		return ""
	}
	return fmt.Sprintf("The user has unsaved changes in %s. They have to save or discard them first.",
		strings.Join(pathsOf(left), ", "))
}

func pathsOf(files []UnsavedFile) []string {
	paths := make([]string, len(files))
	for i, f := range files {
		paths[i] = f.Path
	}
	return paths
}

func unsavedQuestion(files []UnsavedFile) (title, message string) {
	if len(files) == 1 {
		return fmt.Sprintf("Save changes to “%s”?", filepath.Base(files[0].Path)),
			"They are lost if you don’t save them."
	}
	names := pathsOf(files)
	if more := len(names) - unsavedNamesShown; more > 0 {
		names = append(names[:unsavedNamesShown], fmt.Sprintf("and %d more", more))
	}
	return fmt.Sprintf("Save changes to %d files?", len(files)), strings.Join(names, "\n")
}

// askUnsaved waits for the user's save, discard or cancel: in the app's window,
// or in the system's dialog when nobody answers there.
func (a *App) askUnsaved(files []UnsavedFile) string {
	if answer, asked := a.askInWindow(AppQuestion{Unsaved: files}); asked {
		return answer.Unsaved
	}
	if a.app == nil {
		return unsavedCancel
	}
	if a.poster != nil {
		a.poster.BringToFront()
	}
	answer := make(chan string, 1)
	title, message := unsavedQuestion(files)
	dlg := a.app.Dialog.Warning().SetTitle(title).SetMessage(message)
	dlg.AddButton("Save").SetAsDefault().OnClick(func() { answer <- unsavedSave })
	dlg.AddButton("Don’t Save").OnClick(func() { answer <- unsavedDiscard })
	dlg.AddButton("Cancel").SetAsCancel().OnClick(func() { answer <- unsavedCancel })
	dlg.Show()
	return <-answer
}
