//go:build !engine

package main

import (
	"os"
	"path/filepath"
	"strings"

	"github.com/wailsapp/wails/v3/pkg/application"

	"qterm/internal/agentcli"
	"qterm/internal/config"
	"qterm/internal/deeplink"
	"qterm/internal/sessionlaunch"
)

// Links and folders handed to the app by macOS (a qterm:// URL opened from a
// browser or terminal, a folder dropped on the Dock icon) can arrive before
// the main window is listening; they wait here until it is.
var pendingOpens = struct {
	ready bool
	queue []func()
}{}

// whenWindowReady runs fn now when the main window is up, else once it is.
func (a *App) whenWindowReady(fn func()) {
	a.windowMu.Lock()
	if !pendingOpens.ready {
		pendingOpens.queue = append(pendingOpens.queue, fn)
		a.windowMu.Unlock()
		return
	}
	a.windowMu.Unlock()
	go fn()
}

// flushPendingOpens runs what arrived before the main window was ready.
func (a *App) flushPendingOpens() {
	a.windowMu.Lock()
	pendingOpens.ready = true
	queue := pendingOpens.queue
	pendingOpens.queue = nil
	a.windowMu.Unlock()
	for _, fn := range queue {
		go fn()
	}
}

// onOpenedWithURL handles a URL macOS hands the app (its scheme registered in Info.plist).
func (a *App) onOpenedWithURL(raw string) {
	if !deeplink.IsLink(raw) {
		return
	}
	a.whenWindowReady(func() { _ = a.HandleDeepLink(raw) })
}

// onOpenedWithFile opens a folder (or a file's folder) dropped on the Dock
// icon or passed on launch as a project.
func (a *App) onOpenedWithFile(path string) {
	if strings.TrimSpace(path) == "" {
		return
	}
	a.whenWindowReady(func() { _, _ = a.openFolderAsProject(path) })
}

// projectDir resolves what the OS handed over to a folder: files resolve to
// their containing folder.
func projectDir(path string) (string, bool) {
	abs, err := filepath.Abs(strings.TrimSpace(path))
	if err != nil {
		return "", false
	}
	st, err := os.Stat(abs)
	if err != nil {
		return "", false
	}
	if !st.IsDir() {
		abs = filepath.Dir(abs)
	}
	return abs, true
}

// openFolderAsProject adds the folder as a project (or selects it when it is
// one already) and brings the window forward on it.
func (a *App) openFolderAsProject(path string) (config.ProjectMeta, bool) {
	dir, ok := projectDir(path)
	if !ok || a.projects == nil {
		return config.ProjectMeta{}, false
	}
	var project config.ProjectMeta
	found := false
	for _, p := range a.projects.List() {
		if filepath.Clean(p.Path) == dir {
			project, found = p, true
			break
		}
	}
	if !found {
		p, err := a.projects.Add(dir, "")
		if err != nil {
			return config.ProjectMeta{}, false
		}
		project = p
	}
	application.InvokeAsync(a.revealWindow)
	a.emit("deeplink:project-opened", project)
	return project, true
}

// startSessionFromLink opens the link's folder as a project and starts a new
// session there. Any page can open a link, so one that would set an agent to
// work shows the prompt and asks first.
func (a *App) startSessionFromLink(action deeplink.Action) bool {
	project, ok := a.openFolderAsProject(action.Path)
	if !ok {
		return false
	}
	start := func() {
		adapterID := strings.TrimSpace(action.Agent)
		if ad, ok := agentcli.Find(adapterID); !ok || ad.ID() == "plain" {
			adapterID = a.defaultAdapterID()
		}
		dto, err := a.createAgentSession(sessionlaunch.Spec{
			ProjectID: project.ID,
			AdapterID: adapterID,
			View:      a.defaultSessionView(),
		})
		if err != nil {
			a.emit("deeplink:failed", err.Error())
			return
		}
		a.emit("deeplink:session", map[string]any{"sessionId": dto.ID})
		if action.Prompt == "" {
			return
		}
		go func(sid, prompt string) {
			if err := a.submitPromptWhenUp(sid, prompt); err != nil {
				a.emit("deeplink:failed", err.Error())
			}
		}(dto.ID, action.Prompt)
	}
	if action.Prompt == "" {
		start()
		return true
	}
	a.confirmLinkPrompt(project.Name, action.Prompt, start)
	return true
}

// linkPromptShown is how much of a link's prompt the question shows.
const linkPromptShown = 1200

// confirmLinkPrompt asks before a link's prompt is sent to an agent.
func (a *App) confirmLinkPrompt(where, prompt string, onStart func()) {
	if a.app == nil {
		return
	}
	shown := prompt
	if r := []rune(shown); len(r) > linkPromptShown {
		shown = string(r[:linkPromptShown]) + "…"
	}
	go func() {
		q := AppQuestion{
			Title:       "Start a session from a link?",
			Description: "It opens in " + where + " and sends the agent this. Only continue if you opened the link yourself.",
			Items:       []string{shown}, ConfirmLabel: "Start session", Careful: true,
		}
		if answer, asked := a.askInWindow(q); asked {
			if answer.OK {
				onStart()
			}
			return
		}
		application.InvokeAsync(func() {
			dlg := a.app.Dialog.Question().SetTitle(q.Title).SetMessage(q.Description + "\n\n" + shown)
			dlg.AddButton("Cancel").SetAsDefault().SetAsCancel()
			dlg.AddButton(q.ConfirmLabel).OnClick(func() { go onStart() })
			dlg.Show()
		})
	}()
}

// folderArg returns a folder path passed as the first launch argument.
func folderArg(args []string) string {
	if len(args) < 2 {
		return ""
	}
	arg := strings.TrimSpace(args[1])
	if arg == "" || strings.HasPrefix(arg, "-") || deeplink.IsLink(arg) {
		return ""
	}
	if _, ok := projectDir(arg); !ok {
		return ""
	}
	return arg
}
