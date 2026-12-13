package main

import (
	"encoding/base64"
	"fmt"
	"os"
	"os/exec"
	"runtime"
	"strings"
	"time"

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

// SubmitQuickEntry creates an agent session in the project and delivers the prompt.
func (a *App) SubmitQuickEntry(projectID, text string) QuickEntrySubmitResult {
	return a.submitQuickEntry(projectID, text, nil)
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
	res := a.submitQuickEntry(projectID, text, images)
	if !res.OK {
		return fmt.Errorf("%s", res.Error)
	}
	return nil
}

func (a *App) submitQuickEntry(projectID, text string, images []chat.Image) QuickEntrySubmitResult {
	projectID = strings.TrimSpace(projectID)
	text = strings.TrimSpace(text)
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
	adapter := a.defaultAdapterID()
	view := a.defaultSessionView()
	if len(images) > 0 {
		view = sessionlaunch.ViewChat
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
