package main

import (
	"strings"
	"sync"

	"qterm/internal/appwin"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

const (
	botNoteWidth  = 260
	botNoteHeight = 64
	// botNoteInset tucks the note into the bubble window's transparent margin.
	botNoteInset = 10
	// botBubbleMenu is the native menu a right-click on a bot's face opens.
	botBubbleMenu = "bot-bubble"
)

var botBubbleMenuOnce sync.Once

// ensureBotBubbleMenu registers the face's right-click menu. The bubble names
// it with --custom-contextmenu and passes its bot id as the menu data.
func (a *App) ensureBotBubbleMenu() {
	botBubbleMenuOnce.Do(func() {
		menu := application.NewContextMenu(botBubbleMenu)
		menu.Add("Hide bot").OnClick(func(ctx *application.Context) {
			if id := strings.TrimSpace(ctx.ContextMenuData()); id != "" {
				_ = a.SetBotShowBubble(id, false)
			}
		})
		menu.Update()
	})
}

// botNoteSide puts the note left of the face unless that runs off its screen.
func (a *App) botNoteSide(bubbleX, bubbleY int) string {
	left := bubbleX - botNoteWidth + botNoteInset
	if a == nil || a.app == nil {
		if left < 0 {
			return "right"
		}
		return "left"
	}
	for _, s := range a.app.Screen.GetAll() {
		if bubbleX >= s.X && bubbleX < s.X+s.Size.Width && bubbleY >= s.Y && bubbleY < s.Y+s.Size.Height {
			if left < s.X {
				return "right"
			}
			return "left"
		}
	}
	if left < 0 {
		return "right"
	}
	return "left"
}

func (a *App) placeBotNote(botID string, bubbleX, bubbleY int) {
	if a == nil || a.windows == nil {
		return
	}
	w, ok := a.windows.Get(appwin.BotNote(botID))
	if !ok || w == nil || !w.IsVisible() {
		return
	}
	x := bubbleX - botNoteWidth + botNoteInset
	if a.botNoteSide(bubbleX, bubbleY) == "right" {
		x = bubbleX + botBubbleSize - botNoteInset
	}
	w.SetPosition(x, bubbleY+(botBubbleSize-botNoteHeight)/2)
}

// ShowBotNote shows the speech note beside a bot's face.
func (a *App) ShowBotNote(botID string) error {
	botID = strings.TrimSpace(botID)
	if a == nil || a.windows == nil || a.app == nil || botID == "" {
		return nil
	}
	if !a.BotBubbleVisible(botID) {
		return nil
	}
	snap, err := a.GetBotOverlay(botID)
	if err != nil || snap.Note == nil {
		a.HideBotNote(botID)
		return err
	}
	w, err := a.ensureBotNoteWindow(botID)
	if err != nil {
		return err
	}
	w.Show()
	makeOverlayWindowTransparent(w.NativeWindow())
	a.placeBotNote(botID, snap.BubbleX, snap.BubbleY)
	a.emit("bot-note:shown", botID)
	return nil
}

// HideBotNote hides a bot's speech note when present.
func (a *App) HideBotNote(botID string) {
	if a == nil || a.windows == nil {
		return
	}
	if w, ok := a.windows.Get(appwin.BotNote(botID)); ok && w != nil && w.IsVisible() {
		w.Hide()
	}
}

func (a *App) ensureBotNoteWindow(botID string) (application.Window, error) {
	name := appwin.BotNote(botID)
	if w, ok := a.windows.Get(name); ok && w != nil {
		return w, nil
	}
	w, err := a.windows.Ensure(application.WebviewWindowOptions{
		Name:             name,
		Title:            "Bot note",
		Width:            botNoteWidth,
		Height:           botNoteHeight,
		MinWidth:         botNoteWidth,
		MaxWidth:         botNoteWidth,
		MinHeight:        botNoteHeight,
		MaxHeight:        botNoteHeight,
		Frameless:        true,
		AlwaysOnTop:      true,
		DisableResize:    true,
		BackgroundType:   application.BackgroundTypeTransparent,
		BackgroundColour: application.NewRGBA(0, 0, 0, 0),
		URL:              "/?window=bot-note&bot=" + botID,
		Hidden:           true,
		Mac: application.MacWindow{
			Backdrop:      application.MacBackdropTransparent,
			DisableShadow: true,
			CornerType:    application.MacWindowCornerTypeSquare,
			TitleBar:      application.MacTitleBarHidden,
			Appearance:    application.NSAppearanceNameDarkAqua,
			WindowClass:   application.MacWindowClassPanel,
			PanelPreferences: application.MacPanelPreferences{
				FloatingPanel: true,
				NonActivating: true,
			},
			WindowLevel: application.MacWindowLevelFloating,
			CollectionBehavior: application.MacWindowCollectionBehaviorCanJoinAllSpaces |
				application.MacWindowCollectionBehaviorFullScreenAuxiliary |
				application.MacWindowCollectionBehaviorIgnoresCycle,
		},
		Windows: application.WindowsWindow{
			HiddenOnTaskbar: true,
		},
	})
	if err != nil {
		return nil, err
	}
	makeOverlayWindowTransparent(w.NativeWindow())
	w.OnWindowEvent(events.Common.WindowShow, func(_ *application.WindowEvent) {
		makeOverlayWindowTransparent(w.NativeWindow())
	})
	w.OnWindowEvent(events.Common.WindowClosing, func(e *application.WindowEvent) {
		if e != nil {
			e.Cancel()
		}
		a.HideBotNote(botID)
	})
	return w, nil
}
