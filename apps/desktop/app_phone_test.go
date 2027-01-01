package main

import (
	"context"
	"encoding/json"
	"net"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/hostlink"
	"qterm/internal/phonedoor"
	"qterm/internal/tailnet/tailnettest"
)

// Who gets in from elsewhere is for the computer's own window to say: not for a
// page that got in itself, by any of the doors, by name or by number.
func TestWhoGetsInIsSaidInTheAppsOwnWindowOnly(t *testing.T) {
	fake := tailnettest.Install(t)
	a := &App{store: config.NewTestStore(filepath.Join(t.TempDir(), "config.json"))}
	a.makeDoor()
	a.startPhone()
	t.Cleanup(a.closeDoor)

	methods := hostlink.MethodsOf(a)
	numbers := map[string]uint32{}
	for number, name := range methods.Numbers(boundName) {
		numbers[name] = number
	}
	args := map[string][]any{"SavePhoneAccess": {true}, "InvitePhone": nil, "RemovePhone": {"x"}, "OpenInBrowser": nil}
	for door, host := range map[string]*hostlink.Host{"a phone": a.phonePages, "a browser here": a.web, "another computer": a.host} {
		far, near := net.Pipe()
		go host.Serve(near)
		ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
		c, err := hostlink.Dial(ctx, far, func(string, json.RawMessage) {})
		if err != nil {
			t.Fatal(err)
		}
		call := func(method string, args ...any) error {
			raw := []json.RawMessage{}
			for _, v := range args {
				b, _ := json.Marshal(v)
				raw = append(raw, b)
			}
			_, err := c.Call(ctx, method, raw...)
			return err
		}
		for method := range ownWindowOnly {
			if !methods.Has(method) {
				t.Fatalf("there is no %s to guard", method)
			}
			for _, name := range []string{method, "#" + itoa(numbers[method]), "main.App." + method} {
				if err := call(name, args[method]...); err == nil {
					t.Errorf("%s may call %s", door, name)
				}
			}
			if err := call(method, args[method]...); err == nil || err.Error() != errOwnWindowOnly.Error() {
				t.Errorf("%s, %s: %v", door, method, err)
			}
		}
		// It may look.
		if err := call("PhoneAccess"); err != nil {
			t.Errorf("%s can't see the list: %v", door, err)
		}
		c.Close()
		cancel()
	}
	if strings.Contains(fake.Asked(), "--bg") || len(fake.Served().Web) != 0 {
		t.Error("something was turned on")
	}
}

func itoa(n uint32) string { raw, _ := json.Marshal(n); return string(raw) }

// Unlike every other setting, no agent is offered this one, even to ask for.
func TestNoAgentIsOfferedPhoneAccess(t *testing.T) {
	for _, tool := range control.ToolsForCaller(control.Caller{}, control.ToolOpts{}) {
		if strings.Contains(strings.ToLower(tool.Name), "phone") {
			t.Errorf("there is a tool for it: %s", tool.Name)
		}
	}
	a := &App{store: config.NewTestStore(filepath.Join(t.TempDir(), "config.json"))}
	for _, s := range a.askedSettings() {
		if strings.Contains(strings.ToLower(s.Key), "phone") {
			t.Errorf("there is a setting for it: %s", s.Key)
		}
	}
}

func TestPhoneAccessFromTheWindow(t *testing.T) {
	fake := tailnettest.Install(t)
	a := &App{store: config.NewTestStore(filepath.Join(t.TempDir(), "config.json"))}
	a.makeDoor()
	a.phoneDoor.Pages = fstest.MapFS{"browser.html": {Data: []byte("page")}}
	a.startPhone()
	t.Cleanup(a.closeDoor)
	if s := a.PhoneAccess(); s.State != phonedoor.Ready || s.Wanted || s.Devices == nil {
		t.Fatalf("%+v", s)
	}
	if err := a.SavePhoneAccess(true); err != nil {
		t.Fatal(err)
	}
	if invited, err := a.InvitePhone(); err != nil || !strings.HasPrefix(invited.Address, "https://"+tailnettest.Name+":") {
		t.Errorf("%v", err)
	}
	if err := a.SavePhoneAccess(false); err != nil || len(fake.Served().Web) != 0 {
		t.Errorf("%v, left %+v", err, fake.Served())
	}
}
