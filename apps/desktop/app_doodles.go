package main

import (
	"os"
	"path/filepath"

	"qterm/internal/appmode"
	"qterm/internal/control"
	"qterm/internal/doodles"
)

const doodleChangedEvent = "doodle:changed"

// DoodleMenu is what View offers to do with the doodle. The windows report it:
// whether one is hidden is kept on this device, by them.
type DoodleMenu string

const (
	DoodleMenuNone DoodleMenu = "none"
	DoodleMenuHide DoodleMenu = "hide"
	DoodleMenuShow DoodleMenu = "show"
)

func (a *App) startDoodles() {
	opts := doodles.Options{
		DataDir:  a.store.DataDir(),
		Name:     a.accountName,
		OnChange: func(d *doodles.Doodle) { a.emit(doodleChangedEvent, d) },
	}
	if appmode.IsDev {
		// The ones in this working tree, published or not.
		if dir, err := os.Getwd(); err == nil {
			opts.Dir = doodles.DirAbove(dir)
		}
	}
	a.doodles = doodles.New(opts)
	a.doodles.Start()
}

func (a *App) stopDoodles() {
	if a.doodles != nil {
		a.doodles.Stop()
	}
}

func (a *App) accountName() string {
	profile, err := a.GetAccountProfile()
	if err != nil {
		return ""
	}
	return profile.Name
}

// CurrentDoodle is the doodle over the chat boxes now, or null.
func (a *App) CurrentDoodle() *doodles.Doodle {
	if a.doodles == nil {
		return nil
	}
	return a.doodles.Current()
}

// DoodlePage is its page, for a sandboxed frame. "" once rev is no longer out.
func (a *App) DoodlePage(rev string, look doodles.Look) string {
	if a.doodles == nil {
		return ""
	}
	return a.doodles.Page(rev, look)
}

// EndDoodlePreview puts away one an agent was trying.
func (a *App) EndDoodlePreview() {
	if a.doodles != nil {
		a.doodles.EndPreview()
	}
}

// ReportDoodleMenu keeps the View menu on what there is to hide or show.
func (a *App) ReportDoodleMenu(menu DoodleMenu) {
	if before := a.doodleMenu.Swap(menu); before != menu && (before != nil || menu != DoodleMenuNone) {
		a.rebuildAppMenu()
	}
}

func (a *App) doodleMenuLabel() string {
	switch menu, _ := a.doodleMenu.Load().(DoodleMenu); menu {
	case DoodleMenuHide:
		return "Hide Doodle"
	case DoodleMenuShow:
		return "Show Doodle"
	default:
		return ""
	}
}

// DoodlePreview tries a doodle before it is published, which is a commit to
// apps/doodles like any other.
func (h *controlHost) DoodlePreview(_ string, args map[string]any) (any, error) {
	path := argString(args, "path")
	if !filepath.IsAbs(path) {
		return nil, control.Fail("\"path\" must be absolute.")
	}
	st, err := os.Stat(path)
	if err != nil || !st.Mode().IsRegular() {
		return nil, control.Fail("No file at \"" + path + "\".")
	}
	if st.Size() > doodles.MaxPageBytes {
		return nil, control.Fail("A doodle can be 1 MB at most.")
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, control.Fail("Couldn't read \"" + path + "\".")
	}
	if h.app.doodles == nil {
		return nil, control.Fail("The app is not ready.")
	}
	if err := h.app.doodles.Preview(string(data), argString(args, "headline")); err != nil {
		return nil, control.Fail(err.Error())
	}
	return "It is over the chat boxes on this Mac, and nobody else's.", nil
}
