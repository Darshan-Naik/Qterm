//go:build !engine

package main

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"qterm/internal/config"
	"qterm/internal/hostlink"
	"qterm/internal/machines"
)

// machinesApp is an app with a machine it isn't connected to, whose lists are
// as it last kept them.
func machinesApp(t *testing.T) *App {
	t.Helper()
	a := &App{}
	a.machines = machines.New(machines.Options{DataDir: t.TempDir(), Event: func(string, json.RawMessage) {}, Changed: func() {}})
	a.machines.Start([]config.MachineMeta{{ID: "devbox", Name: "Dev box", Address: "devbox", Off: true}})
	return a
}

// post makes a window's call, answered here with what it was asked.
func post(t *testing.T, a *App, headers map[string]string, body string) (int, string) {
	t.Helper()
	h := a.routeCalls(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		if strings.Contains(string(raw), "ListProjectGroups") {
			_, _ = io.WriteString(w, `[{"id":"g1","name":"Mine"}]`)
			return
		}
		_, _ = fmt.Fprintf(w, "here:%s", raw)
	}))
	r := httptest.NewRequest(http.MethodPost, runtimePath, strings.NewReader(body))
	for k, v := range headers {
		r.Header.Set(k, v)
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w.Code, w.Body.String()
}

func callBody(method string, args ...any) string {
	raw, _ := json.Marshal(map[string]any{"object": 0, "method": 0, "args": map[string]any{"call-id": "1", "methodName": "main.App." + method, "args": args}})
	return string(raw)
}

func TestCallsAboutThisComputerAreUntouched(t *testing.T) {
	a := machinesApp(t)
	for _, body := range []string{
		callBody("GetGitStatus", "/Users/me/api"),
		callBody("ChatSend", "s1", "tell me of /@devbox/x", []any{}),
		`{"object":6,"method":3,"args":null}`,
		`not json`,
	} {
		if code, got := post(t, a, nil, body); code != 200 || got != "here:"+body {
			t.Errorf("%s: %d %s", body, code, got)
		}
	}
}

func TestCallsAboutAMachineAreItsOwn(t *testing.T) {
	code, got := post(t, machinesApp(t), nil, callBody("GetGitStatus", "/@devbox/home/me/api"))
	if code != http.StatusUnprocessableEntity || !strings.Contains(got, "Dev box isn't connected") {
		t.Errorf("%d %s: a call for the machine was not sent there", code, got)
	}
}

func TestMachinesAreListedAsGroups(t *testing.T) {
	_, got := post(t, machinesApp(t), nil, callBody("ListProjectGroups"))
	var groups []struct{ ID, Name, Machine string }
	if err := json.Unmarshal([]byte(got), &groups); err != nil || len(groups) != 2 || groups[1].Machine != "devbox" || groups[1].ID != machines.GroupID("devbox") {
		t.Errorf("groups = %s (%v)", got, err)
	}
}

func TestACallInPartsIsPutTogether(t *testing.T) {
	a := machinesApp(t)
	h := a.routeCalls(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get(chunkIDHeader) != "" {
			t.Error("passed on as a part")
		}
		raw, _ := io.ReadAll(r.Body)
		_, _ = w.Write(raw)
	}))
	body := callBody("ChatSend", "s1", strings.Repeat("x", 100))
	cut := len(body) / 2
	for i, part := range []string{body[:cut], body[cut:]} {
		r := httptest.NewRequest(http.MethodPost, runtimePath, strings.NewReader(part))
		r.Header.Set(chunkIDHeader, "c1")
		r.Header.Set(chunkIndexHeader, fmt.Sprint(i))
		r.Header.Set(chunkTotalHeader, "2")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		want := ""
		if i == 1 {
			want = body
		}
		if w.Code != 200 || w.Body.String() != want {
			t.Errorf("part %d: %d %q", i, w.Code, w.Body.String())
		}
	}
}

// The generated bindings call by number: if how it is made ever changed, calls
// about a machine would quietly be answered here.
func TestBindingNumbersAreKnown(t *testing.T) {
	m := hostlink.MethodsOf(&App{}).Numbers(boundName)
	raw := readFile(t, "frontend/bindings/qterm/app.ts")
	for _, name := range []string{"ListSessions", "WriteSession", "GetGitStatus", "ChatSend"} {
		_, after, ok := strings.Cut(raw, "export function "+name+"(")
		if !ok {
			t.Fatalf("no binding for %s", name)
		}
		_, after, _ = strings.Cut(after, "$Call.ByID(")
		var id uint32
		if _, err := fmt.Sscanf(after, "%d", &id); err != nil {
			t.Fatal(err)
		}
		if got := m[id]; got != name {
			t.Errorf("number %d is %q, want %s", id, got, name)
		}
	}
}

func readFile(t *testing.T, path string) string {
	t.Helper()
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

func TestHidingAMachineIsOnlyForTheSidebar(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	store, err := config.NewStore()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(store.Close)
	a := machinesApp(t)
	a.store = store
	_ = store.Update(func(cfg *config.AppConfig) {
		cfg.Machines = []config.MachineMeta{{ID: "devbox", Name: "Dev box", Address: "devbox", Manual: true}}
	})
	before := a.machines.States()[0]
	if err := a.MachineSetHidden("devbox", true); err != nil {
		t.Fatal(err)
	}
	saved, now := store.Get().Machines[0], a.machines.States()[0]
	if !saved.Hidden || !saved.Manual || !now.Hidden || now.Status != before.Status {
		t.Errorf("saved %+v, now %+v", saved, now)
	}
	if err := a.MachineSetHidden("devbox", false); err != nil || store.Get().Machines[0].Hidden {
		t.Errorf("not back: %v", err)
	}
	if err := a.MachineSetHidden("gone", true); err == nil {
		t.Error("hid a machine that isn't there")
	}
}
