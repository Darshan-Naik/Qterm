//go:build !engine

package appwin

import (
	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

// Overlay describes a floating panel: borderless and see-through, above other
// apps on every Space, and used without bringing Qterm forward.
type Overlay struct {
	Name  string
	Title string
	URL   string
	// Width and Height are the opening size. The panel keeps it unless
	// MinWidth and MinHeight say how far it may shrink.
	Width     int
	Height    int
	MinWidth  int
	MinHeight int
	// Level is how high it floats. Empty means the floating level.
	Level application.MacWindowLevel
	// Dismissable hides it on Escape and when it loses the keyboard.
	Dismissable bool
	// KeyIfNeeded leaves the keyboard alone until something is typed into.
	KeyIfNeeded bool
	// OnClose runs instead of closing the window, which is kept for reuse.
	// Nil lets it close for good.
	OnClose func()
}

func (o Overlay) options() application.WebviewWindowOptions {
	level := o.Level
	if level == "" {
		level = application.MacWindowLevelFloating
	}
	opts := application.WebviewWindowOptions{
		Name:             o.Name,
		Title:            o.Title,
		URL:              o.URL,
		Width:            o.Width,
		Height:           o.Height,
		MinWidth:         o.MinWidth,
		MinHeight:        o.MinHeight,
		Frameless:        true,
		AlwaysOnTop:      true,
		Hidden:           true,
		HideOnFocusLost:  o.Dismissable,
		HideOnEscape:     o.Dismissable,
		BackgroundType:   application.BackgroundTypeTransparent,
		BackgroundColour: application.NewRGBA(0, 0, 0, 0),
		Mac: application.MacWindow{
			Backdrop:      application.MacBackdropTransparent,
			DisableShadow: true,
			CornerType:    application.MacWindowCornerTypeSquare,
			TitleBar:      application.MacTitleBarHidden,
			Appearance:    application.NSAppearanceNameDarkAqua,
			WindowClass:   application.MacWindowClassPanel,
			PanelPreferences: application.MacPanelPreferences{
				FloatingPanel:          true,
				NonActivating:          true,
				BecomesKeyOnlyIfNeeded: o.KeyIfNeeded,
			},
			WindowLevel: level,
			CollectionBehavior: application.MacWindowCollectionBehaviorCanJoinAllSpaces |
				application.MacWindowCollectionBehaviorFullScreenAuxiliary |
				application.MacWindowCollectionBehaviorIgnoresCycle,
		},
		Windows: application.WindowsWindow{
			HiddenOnTaskbar: true,
		},
	}
	if o.MinWidth == 0 && o.MinHeight == 0 {
		opts.DisableResize = true
		opts.MinWidth, opts.MaxWidth = o.Width, o.Width
		opts.MinHeight, opts.MaxHeight = o.Height, o.Height
	}
	return opts
}

// EnsureOverlay returns the named panel, creating it hidden when missing.
// onCreate, if set, runs once for a new window, to add its own listeners.
func (r *Registry) EnsureOverlay(o Overlay, onCreate func(w application.Window)) (application.Window, error) {
	if w, ok := r.Get(o.Name); ok && w != nil {
		return w, nil
	}
	w, err := r.Ensure(o.options())
	if err != nil {
		return nil, err
	}
	makeTransparent(w.NativeWindow())
	// Showing a window paints its background again.
	w.OnWindowEvent(events.Common.WindowShow, func(_ *application.WindowEvent) {
		makeTransparent(w.NativeWindow())
	})
	if o.OnClose != nil {
		w.OnWindowEvent(events.Common.WindowClosing, func(e *application.WindowEvent) {
			if e != nil {
				e.Cancel()
			}
			o.OnClose()
		})
	}
	if onCreate != nil {
		onCreate(w)
	}
	return w, nil
}

// ShowOverlay shows a panel with nothing behind what it draws.
func ShowOverlay(w application.Window) {
	w.Show()
	makeTransparent(w.NativeWindow())
}
