//go:build !engine

package main

import (
	"encoding/base64"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"sync"
	"time"

	"qterm/internal/agentcli"
	"qterm/internal/appwin"
	"qterm/internal/chat"
	"qterm/internal/git"
	"qterm/internal/project"
	"qterm/internal/prompttext"
	"qterm/internal/sessionlaunch"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

const (
	quickEntryWidth  = 640
	quickEntryHeight = 110
	quickEntryMinH   = 64
	// Tall enough for a long prompt with the agent picker open under it.
	quickEntryMaxH = 720
)

func (a *App) toggleQuickEntry() {
	if a == nil || a.windows == nil {
		return
	}
	if w, ok := a.windows.Get(appwin.Prompt); ok && w != nil && w.IsVisible() && w.IsFocused() {
		a.HideNamedWindow(appwin.Prompt)
		return
	}
	_ = a.ShowQuickEntry()
}

// ShowQuickEntry creates (if needed) and focuses the floating prompt window.
func (a *App) ShowQuickEntry() error {
	if a == nil || a.windows == nil || a.app == nil {
		return fmt.Errorf("app is not ready")
	}
	w, err := a.ensureQuickEntryWindow()
	if err != nil {
		return err
	}
	w.Show()
	w.Focus()
	a.emit("quick-entry:shown")
	return nil
}

// HideQuickEntry hides the floating prompt window.
func (a *App) HideQuickEntry() {
	a.HideNamedWindow(appwin.Prompt)
}

// ResizeQuickEntry sets the floating prompt window height (content-driven).
func (a *App) ResizeQuickEntry(height int) {
	w, ok := a.windows.Get(appwin.Prompt)
	if !ok || w == nil {
		return
	}
	if height < quickEntryMinH {
		height = quickEntryMinH
	}
	if height > quickEntryMaxH {
		height = quickEntryMaxH
	}
	w.SetSize(quickEntryWidth, height)
}

func (a *App) ensureQuickEntryWindow() (application.Window, error) {
	if w, ok := a.windows.Get(appwin.Prompt); ok && w != nil {
		return w, nil
	}
	w, err := a.windows.Ensure(application.WebviewWindowOptions{
		Name:             appwin.Prompt,
		Title:            "Quick Entry",
		Width:            quickEntryWidth,
		Height:           quickEntryHeight,
		MinWidth:         quickEntryWidth,
		MaxWidth:         quickEntryWidth,
		MinHeight:        quickEntryMinH,
		MaxHeight:        quickEntryMaxH,
		Frameless:        true,
		AlwaysOnTop:      true,
		DisableResize:    true,
		BackgroundType:   application.BackgroundTypeTransparent,
		BackgroundColour: application.NewRGBA(0, 0, 0, 0),
		URL:              "/?window=prompt",
		Hidden:           true,
		Mac: application.MacWindow{
			Backdrop:   application.MacBackdropTransparent,
			CornerType: application.MacWindowCornerTypeSquare,
			TitleBar:   application.MacTitleBarHidden,
		},
		Windows: application.WindowsWindow{
			HiddenOnTaskbar: true,
		},
	})
	if err != nil {
		return nil, err
	}
	w.OnWindowEvent(events.Common.WindowLostFocus, func(_ *application.WindowEvent) {
		// Hide on blur so the box behaves like a launcher.
		a.HideNamedWindow(appwin.Prompt)
	})
	w.OnWindowEvent(events.Common.WindowClosing, func(e *application.WindowEvent) {
		if e != nil {
			e.Cancel()
		}
		a.HideNamedWindow(appwin.Prompt)
	})
	return w, nil
}

// QuickEntrySubmitResult is the outcome of submitting a floating prompt.
type QuickEntrySubmitResult struct {
	OK        bool   `json:"ok"`
	Error     string `json:"error,omitempty"`
	SessionID string `json:"sessionId,omitempty"`
}

// CaptureQuickEntryScreenshot captures the screen on macOS (hiding the floating
// Quick Entry window briefly if open) and returns a PNG data URL.
func (a *App) CaptureQuickEntryScreenshot() (string, error) {
	if runtime.GOOS != "darwin" {
		return "", fmt.Errorf("screenshot capture is only supported on macOS")
	}
	var promptWin application.Window
	wasVisible := false
	if a != nil && a.windows != nil {
		if w, ok := a.windows.Get(appwin.Prompt); ok && w != nil && w.IsVisible() {
			promptWin = w
			wasVisible = true
			w.Hide()
			// Let macOS remove the floating prompt window before capturing.
			time.Sleep(180 * time.Millisecond)
		}
	}
	if wasVisible && promptWin != nil {
		defer func() {
			promptWin.Show()
			promptWin.Focus()
		}()
	}

	tmp, err := os.CreateTemp("", "qterm-quickentry-*.png")
	if err != nil {
		return "", err
	}
	path := tmp.Name()
	_ = tmp.Close()
	defer os.Remove(path)

	if out, err := exec.Command("screencapture", "-x", "-t", "png", path).CombinedOutput(); err != nil {
		msg := strings.TrimSpace(string(out))
		if msg != "" {
			return "", fmt.Errorf("screenshot capture failed: %s", msg)
		}
		return "", fmt.Errorf("screenshot capture failed: %w", err)
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return "", err
	}
	if len(data) == 0 {
		return "", fmt.Errorf("screenshot capture produced an empty image")
	}
	return "data:image/png;base64," + base64.StdEncoding.EncodeToString(data), nil
}

// QuickEntryWorktrees is each project's linked worktrees, by project id.
// Projects without any are left out.
func (a *App) QuickEntryWorktrees() map[string][]git.Worktree {
	out := map[string][]git.Worktree{}
	var (
		mu    sync.Mutex
		wg    sync.WaitGroup
		slots = make(chan struct{}, 4)
	)
	for _, p := range a.projects.List() {
		if p.ID == project.HomeID || p.Path == "" {
			continue
		}
		wg.Go(func() {
			slots <- struct{}{}
			trees := a.linkedWorktrees(p.Path)
			<-slots
			if len(trees) == 0 {
				return
			}
			mu.Lock()
			out[p.ID] = trees
			mu.Unlock()
		})
	}
	wg.Wait()
	return out
}

// linkedWorktrees are the checkouts of a project a session can run in besides
// its own folder.
func (a *App) linkedWorktrees(path string) []git.Worktree {
	return slices.DeleteFunc(a.ListGitWorktrees(path), func(w git.Worktree) bool {
		return w.Main || w.Bare || w.Prunable
	})
}

// QuickEntryChat is the mode, model and effort picked in the box for one
// session. Empty fields keep the agent's defaults.
type QuickEntryChat struct {
	PermissionMode string `json:"permissionMode,omitempty"`
	Model          string `json:"model,omitempty"`
	Effort         string `json:"effort,omitempty"`
}

// QuickEntryInput is a Quick Entry submission with the box's choices.
type QuickEntryInput struct {
	ProjectID string `json:"projectId"`
	// Worktree is a linked worktree of the project to run in, by its path; ""
	// is the project's own folder.
	Worktree     string          `json:"worktree,omitempty"`
	Text         string          `json:"text"`
	ImageDataURL string          `json:"imageDataUrl,omitempty"`
	AdapterID    string          `json:"adapterId,omitempty"`
	Chat         *QuickEntryChat `json:"chat,omitempty"`
	Boosts       chat.Boosts     `json:"boosts,omitzero"`
}

// SubmitQuickEntry creates an agent session in the project and delivers the prompt.
func (a *App) SubmitQuickEntry(projectID, text string) QuickEntrySubmitResult {
	return a.submitQuickEntry(quickEntryRequest{projectID: projectID, text: text})
}

// SubmitQuickEntryWith starts a session with the agent, mode, model and
// effort picked in the box. An empty agent means the default one.
func (a *App) SubmitQuickEntryWith(in QuickEntryInput) QuickEntrySubmitResult {
	req := quickEntryRequest{projectID: in.ProjectID, worktree: strings.TrimSpace(in.Worktree), text: in.Text, adapterID: in.AdapterID, chat: in.Chat, boosts: in.Boosts}
	if strings.TrimSpace(in.ImageDataURL) != "" {
		img, err := decodeQuickEntryImage(in.ImageDataURL)
		if err != nil {
			return QuickEntrySubmitResult{OK: false, Error: err.Error()}
		}
		req.images = []chat.Image{img}
	}
	return a.submitQuickEntry(req)
}

// SubmitQuickEntryWithImage decodes an optional image data URL and submits it
// alongside the Quick Entry prompt.
func (a *App) SubmitQuickEntryWithImage(projectID, text, imageDataURL string) error {
	var images []chat.Image
	if strings.TrimSpace(imageDataURL) != "" {
		img, err := decodeQuickEntryImage(imageDataURL)
		if err != nil {
			return err
		}
		images = []chat.Image{img}
	}
	res := a.submitQuickEntry(quickEntryRequest{projectID: projectID, text: text, images: images})
	if !res.OK {
		return fmt.Errorf("%s", res.Error)
	}
	return nil
}

type quickEntryRequest struct {
	projectID string
	worktree  string
	text      string
	images    []chat.Image
	adapterID string
	chat      *QuickEntryChat
	boosts    chat.Boosts
}

// quickEntryAdapter checks a picked agent: empty means the default; the
// plain terminal, a switched-off or unknown agent is refused.
func (a *App) quickEntryAdapter(id string) (string, error) {
	id = strings.TrimSpace(id)
	if id == "" {
		return a.defaultAdapterID(), nil
	}
	if id == "plain" || a.isProviderDisabled(id) {
		return "", fmt.Errorf("That agent is turned off.")
	}
	dataDir := ""
	if a.store != nil {
		dataDir = a.store.DataDir()
	}
	for _, cli := range agentcli.ListCLIs(dataDir) {
		if cli.ID == id {
			return id, nil
		}
	}
	return "", fmt.Errorf("That agent is no longer in the app.")
}

func (a *App) submitQuickEntry(req quickEntryRequest) QuickEntrySubmitResult {
	projectID := strings.TrimSpace(req.projectID)
	text := strings.TrimSpace(req.text)
	images := req.images
	if projectID == "" {
		return QuickEntrySubmitResult{OK: false, Error: "Pick a project first."}
	}
	if text == "" && len(images) == 0 {
		return QuickEntrySubmitResult{OK: false, Error: "Write a prompt first."}
	}
	if text == "" && len(images) > 0 {
		text = "Look at this screenshot."
	}
	proj, ok := a.projects.Get(projectID)
	if !ok {
		return QuickEntrySubmitResult{OK: false, Error: "That project is no longer in the app."}
	}
	if req.worktree != "" && !slices.ContainsFunc(a.linkedWorktrees(proj.Path), func(w git.Worktree) bool { return w.Path == req.worktree }) {
		return QuickEntrySubmitResult{OK: false, Error: "That worktree is gone. Pick another."}
	}
	adapter, err := a.quickEntryAdapter(req.adapterID)
	if err != nil {
		return QuickEntrySubmitResult{OK: false, Error: err.Error()}
	}
	_, hasChat := a.chatProvider(adapter)
	view := a.defaultSessionView()
	if len(images) > 0 && hasChat {
		view = sessionlaunch.ViewChat
	}
	if view == sessionlaunch.ViewChat && !hasChat {
		view = sessionlaunch.ViewCLI
	}
	// A terminal agent can't take an image over the pty, but it reads one
	// from a path named in the prompt.
	if len(images) > 0 && view != sessionlaunch.ViewChat {
		if path, err := writeQuickEntryImage(images[0]); err == nil {
			text += "\n\nScreenshot: " + path
		}
		images = nil
	}
	sess, err := a.createAgentSession(sessionlaunch.Spec{
		ProjectID: projectID,
		Cwd:       req.worktree,
		AdapterID: adapter,
		View:      view,
		Name:      truncatePromptTitle(text),
		NewChat:   true,
	})
	if err != nil {
		return QuickEntrySubmitResult{OK: false, Error: err.Error()}
	}
	// The box's choices are for this session only; the agent's defaults
	// for new chats stay as they are.
	if view == sessionlaunch.ViewChat && req.chat != nil {
		a.applyChatChoices(sess.ID, req.chat.Model, req.chat.Effort, req.chat.PermissionMode)
	}
	if view == sessionlaunch.ViewChat && req.boosts != (chat.Boosts{}) {
		a.setBoosts(sess.ID, req.boosts)
		_ = a.applyBoosts(sess.ID, false)
	}
	a.HideQuickEntry()
	a.revealWindow()
	a.emit("app:focus-session", sess.ID)
	// Deliver after a short delay so the PTY / chat view can mount.
	go func(id, prompt string, imgs []chat.Image) {
		time.Sleep(400 * time.Millisecond)
		if len(imgs) > 0 && a.chat != nil && a.isChatView(id) {
			_ = a.chat.SendWith(id, prompt, chat.Delivery{Images: imgs})
			return
		}
		_ = a.submitPromptWhenUp(id, prompt)
	}(sess.ID, text, images)
	return QuickEntrySubmitResult{OK: true, SessionID: sess.ID}
}

func writeQuickEntryImage(img chat.Image) (string, error) {
	data, err := base64.StdEncoding.DecodeString(img.Data)
	if err != nil {
		return "", err
	}
	dir := filepath.Join(os.TempDir(), "qterm-quick-entry")
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return "", err
	}
	f, err := os.CreateTemp(dir, "screenshot-*.png")
	if err != nil {
		return "", err
	}
	defer f.Close()
	if _, err := f.Write(data); err != nil {
		return "", err
	}
	return f.Name(), nil
}

func decodeQuickEntryImage(dataURL string) (chat.Image, error) {
	raw := strings.TrimSpace(dataURL)
	if raw == "" {
		return chat.Image{}, fmt.Errorf("missing image data")
	}
	mediaType := "image/png"
	payload := raw
	if strings.HasPrefix(raw, "data:") {
		comma := strings.IndexByte(raw, ',')
		if comma < 0 {
			return chat.Image{}, fmt.Errorf("invalid image data URL")
		}
		header := raw[len("data:"):comma]
		payload = raw[comma+1:]
		if semi := strings.IndexByte(header, ';'); semi >= 0 {
			if mt := strings.TrimSpace(header[:semi]); mt != "" {
				mediaType = mt
			}
		} else if mt := strings.TrimSpace(header); mt != "" {
			mediaType = mt
		}
	}
	payload = strings.TrimSpace(payload)
	if payload == "" {
		return chat.Image{}, fmt.Errorf("empty image payload")
	}
	decoded, err := base64.StdEncoding.DecodeString(payload)
	if err != nil || len(decoded) == 0 {
		return chat.Image{}, fmt.Errorf("invalid base64 image payload")
	}
	return chat.Image{MediaType: mediaType, Data: payload}, nil
}

func truncatePromptTitle(text string) string {
	text = strings.Join(strings.Fields(prompttext.Readable(text)), " ")
	if text == "" {
		return "Quick Entry"
	}
	const max = 48
	runes := []rune(text)
	if len(runes) <= max {
		return text
	}
	return string(runes[:max-1]) + "…"
}
