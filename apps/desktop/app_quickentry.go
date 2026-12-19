package main

import (
	"encoding/base64"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"time"

	"qterm/internal/agentcli"
	"qterm/internal/appwin"
	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/globhotkey"
	"qterm/internal/sessionlaunch"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

const (
	quickEntryWidth   = 640
	quickEntryHeight  = 110
	quickEntryMinH    = 64
	quickEntryMaxH    = 520
)

func (a *App) initQuickEntryHotkey() {
	chord := globhotkey.DefaultQuickEntry()
	if a.store != nil {
		if c := a.store.Get().QuickEntryHotkey; c != nil && strings.TrimSpace(c.Key) != "" {
			chord = *c
		} else if a.store.Get().QuickEntryHotkeyDisabled {
			return
		}
	}
	_ = globhotkey.RegisterNamed(globhotkey.IDQuickEntry, chord, func() {
		a.toggleQuickEntry()
	})
}

// SaveQuickEntryHotkey registers the system-wide Quick Entry chord.
// Empty key disables the global shortcut.
func (a *App) SaveQuickEntryHotkey(chord config.KeyChord) error {
	if strings.TrimSpace(chord.Key) == "" {
		globhotkey.UnregisterNamed(globhotkey.IDQuickEntry)
		return a.store.Update(func(cfg *config.AppConfig) {
			cfg.QuickEntryHotkey = nil
			cfg.QuickEntryHotkeyDisabled = true
		})
	}
	if err := globhotkey.RegisterNamed(globhotkey.IDQuickEntry, chord, func() {
		a.toggleQuickEntry()
	}); err != nil {
		return err
	}
	def := globhotkey.DefaultQuickEntry()
	return a.store.Update(func(cfg *config.AppConfig) {
		cfg.QuickEntryHotkeyDisabled = false
		if globhotkey.ChordEqual(chord, def) {
			cfg.QuickEntryHotkey = nil
			return
		}
		c := chord
		cfg.QuickEntryHotkey = &c
	})
}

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
		BackgroundColour: application.NewRGB(28, 28, 28),
		URL:              "/?window=prompt",
		Hidden:           true,
		Mac: application.MacWindow{
			Backdrop:   application.MacBackdropTransparent,
			TitleBar:   application.MacTitleBarHidden,
			Appearance: application.NSAppearanceNameDarkAqua,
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

// QuickEntryChat is the mode, model and effort picked in the box for one
// session. Empty fields keep the agent's defaults.
type QuickEntryChat struct {
	PermissionMode string `json:"permissionMode,omitempty"`
	Model          string `json:"model,omitempty"`
	Effort         string `json:"effort,omitempty"`
}

// QuickEntryInput is a Quick Entry submission with the box's choices.
type QuickEntryInput struct {
	ProjectID    string          `json:"projectId"`
	Text         string          `json:"text"`
	ImageDataURL string          `json:"imageDataUrl,omitempty"`
	AdapterID    string          `json:"adapterId,omitempty"`
	Chat         *QuickEntryChat `json:"chat,omitempty"`
}

// SubmitQuickEntry creates an agent session in the project and delivers the prompt.
func (a *App) SubmitQuickEntry(projectID, text string) QuickEntrySubmitResult {
	return a.submitQuickEntry(quickEntryRequest{projectID: projectID, text: text})
}

// SubmitQuickEntryWith starts a session with the agent, mode, model and
// effort picked in the box. An empty agent means the default one.
func (a *App) SubmitQuickEntryWith(in QuickEntryInput) QuickEntrySubmitResult {
	req := quickEntryRequest{projectID: in.ProjectID, text: in.Text, adapterID: in.AdapterID, chat: in.Chat}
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
	text      string
	images    []chat.Image
	adapterID string
	chat      *QuickEntryChat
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
	if _, ok := a.projects.Get(projectID); !ok {
		return QuickEntrySubmitResult{OK: false, Error: "That project is no longer in the app."}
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
		AdapterID: adapter,
		View:      view,
		Name:      truncatePromptTitle(text),
	})
	if err != nil {
		return QuickEntrySubmitResult{OK: false, Error: err.Error()}
	}
	// The box's choices are for this session only; the agent's defaults
	// for new chats stay as they are.
	if view == sessionlaunch.ViewChat && req.chat != nil {
		a.applyQuickEntryChat(sess.ID, *req.chat)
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
		_ = a.submitPrompt(id, prompt)
	}(sess.ID, text, images)
	return QuickEntrySubmitResult{OK: true, SessionID: sess.ID}
}

// applyQuickEntryChat sets model, then effort (the model decides which
// levels exist), then mode. Each is best effort: the session still starts.
func (a *App) applyQuickEntryChat(sessionID string, c QuickEntryChat) {
	if a.chat == nil {
		return
	}
	if m := strings.TrimSpace(c.Model); m != "" {
		_, _ = a.ChatSetModel(sessionID, m)
	}
	if e := strings.TrimSpace(c.Effort); e != "" {
		_, _ = a.ChatSetEffort(sessionID, e)
	}
	if p := strings.TrimSpace(c.PermissionMode); p != "" {
		_, _ = a.ChatSetPermissionMode(sessionID, p)
	}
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
	text = strings.Join(strings.Fields(text), " ")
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
