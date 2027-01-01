package main

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"strconv"
	"strings"

	"qterm/internal/hostlink"
)

// The same page in a browser on this computer, joined to this engine. It gets
// what the app's own windows do; what only a Mac's window can show it leaves
// out by itself (inMacApp in packages/ui/src/engine/link.ts).

// boundName is what the app's calls are bound under, in the page's bindings.
const boundName = "main.App"

var errNotThere = errors.New("This page doesn't have that.")

// makeWeb sets up what a browser talks to. Before anything else runs, as makeDoor.
func (a *App) makeWeb() {
	a.web = a.pagesHost()
	a.webDoor.Serve = a.web.Serve
	a.webDoor.Pages = builtPages()
}

// pagesHost answers pages that aren't in the app's own window, but for the calls
// that are left out.
func (a *App) pagesHost(leftOut ...string) *hostlink.Host {
	methods := hostlink.MethodsOf(a)
	numbers := methods.Numbers(boundName)
	return hostlink.NewHost(hostlink.Hello{App: !hosted}, func(method string, args []json.RawMessage) (any, error) {
		// The bindings call by number.
		if number, ok := strings.CutPrefix(method, "#"); ok {
			if id, err := strconv.ParseUint(number, 10, 32); err == nil {
				method = numbers[uint32(id)]
			}
		}
		if ownWindowOnly[method] {
			return nil, errOwnWindowOnly
		}
		if slices.Contains(leftOut, method) {
			return nil, errNotThere
		}
		raw, err := a.answerPage(context.Background(), method, args, func(args []json.RawMessage) (json.RawMessage, error) {
			result, err := methods.Call(method, args)
			if err != nil || result == nil {
				return nil, err
			}
			return json.Marshal(result)
		})
		if err != nil || len(raw) == 0 {
			return nil, err
		}
		return raw, nil
	})
}

// OpenInBrowser shows the app in the system's browser. The address lets in the
// one page it opens.
func (a *App) OpenInBrowser() error {
	address, err := a.webDoor.Open()
	if err != nil {
		return err
	}
	return a.openURL(address)
}

// BrowserPagesOn reports whether browsers on this computer may be joined.
func (a *App) BrowserPagesOn() bool { return a.webDoor.On() }

// CloseBrowserPages lets every page in a browser go, and no more in.
func (a *App) CloseBrowserPages() { a.webDoor.Close() }
