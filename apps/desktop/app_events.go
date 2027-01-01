package main

import "qterm/internal/hostlink"

// What the engine has to say, to whoever shows it: this app's own windows, a
// browser, and the user's other computers.

func (a *App) emit(name string, data ...any) {
	if !a.running() || name == "" {
		return
	}
	a.emitHere(name, data...)
	if a.host.Watched() {
		a.host.Publish(name, eventBody(data))
	}
}

// emitHere is emit for the pages on this computer alone. What comes from a
// machine goes no further: two computers that show each other would echo it for
// ever.
func (a *App) emitHere(name string, data ...any) {
	if !a.running() || name == "" {
		return
	}
	a.showInWindows(name, data...)
	for _, pages := range []*hostlink.Host{a.web, a.phonePages} {
		if pages.Watched() {
			pages.Publish(name, eventBody(data))
		}
	}
}

// eventBody is what a page is given: a lone value as it is, several as a list.
func eventBody(data []any) any {
	switch len(data) {
	case 0:
		return nil
	case 1:
		return data[0]
	}
	return data
}

// watched reports whether anybody is connected to the engine.
func (a *App) watched() bool {
	return a != nil && (a.host.Watched() || a.web.Watched() || a.phonePages.Watched())
}
