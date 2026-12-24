// Package panel is the notch's windows: one see-through panel per display with
// a camera housing, above the menu bar, loading only the notch's own page.
package panel

import (
	"strconv"
	"sync"
	"sync/atomic"

	"qterm/internal/appwin"
	"qterm/internal/notch"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

const (
	// SnapshotEvent carries a notch.Snapshot to a panel's page.
	SnapshotEvent = "notch:snapshot"
	// PointerEvent tells the page where the pointer is over it. A page whose
	// window isn't the key one is never told by the system, so nothing in it
	// would light up under the pointer.
	PointerEvent = "notch:pointer"
)

// Pointer is what PointerEvent carries, in the page's own coordinates.
type Pointer struct {
	X  int  `json:"x"`
	Y  int  `json:"y"`
	On bool `json:"on"`
}

// Desk opens the panels and follows the pointer.
type Desk struct {
	windows *appwin.Registry
	cursor  func() (x, y int, ok bool)

	// opened numbers the windows, as a display can come back while its last
	// panel is still closing.
	opened atomic.Uint64

	mu           sync.Mutex
	keyboardLost func(displayID uint32)
}

// NewDesk makes a desk that opens its windows through windows.
func NewDesk(windows *appwin.Registry, cursor func() (x, y int, ok bool)) *Desk {
	return &Desk{windows: windows, cursor: cursor}
}

// Report connects the desk's news: pointer moves, and a panel losing the
// keyboard to another app.
func (d *Desk) Report(pointer func(notch.Point), keyboardLost func(displayID uint32)) {
	onPointer.Store(&pointer)
	d.mu.Lock()
	d.keyboardLost = keyboardLost
	d.mu.Unlock()
}

// Open implements notch.Desk.
func (d *Desk) Open(disp notch.Display) notch.Panel {
	return &window{desk: d, id: disp.ID}
}

// Cursor implements notch.Desk.
func (d *Desk) Cursor() (notch.Point, bool) {
	x, y, ok := d.cursor()
	return notch.Point{X: x, Y: y}, ok
}

// Watch implements notch.Desk.
func (d *Desk) Watch(zones []notch.Rect) {
	watch(zones)
}

func (d *Desk) lostKeyboard(id uint32) {
	d.mu.Lock()
	fn := d.keyboardLost
	d.mu.Unlock()
	if fn != nil {
		fn(id)
	}
}

// window is one display's panel. Everything done to it is queued, because
// windows are only touched on the main thread and callers can't wait for it.
type window struct {
	desk *Desk
	id   uint32
	ops  queue

	// win and closed belong to the queue.
	win    application.Window
	closed bool

	mu      sync.Mutex
	pointer Pointer
	queued  bool
}

// with runs fn on the panel's window, opening it first if need be.
func (w *window) with(fn func(win application.Window)) {
	w.ops.do(func() {
		if w.closed {
			return
		}
		if w.win == nil && !w.open() {
			return
		}
		fn(w.win)
	})
}

func (w *window) open() bool {
	id := strconv.FormatUint(uint64(w.id), 10)
	win, err := w.desk.windows.EnsureOverlay(appwin.Overlay{
		Name:   appwin.Notch(id + "-" + strconv.FormatUint(w.desk.opened.Add(1), 10)),
		Title:  "Notch",
		URL:    "/notch.html?display=" + id,
		Width:  notch.PanelWidth,
		Height: notch.PanelHeight,
		Level:  application.MacWindowLevelPopUpMenu,
	}, func(win application.Window) {
		win.SetIgnoreMouseEvents(true)
		win.OnWindowEvent(events.Common.WindowLostFocus, func(_ *application.WindowEvent) {
			w.desk.lostKeyboard(w.id)
		})
	})
	if err != nil {
		println("notch panel:", err.Error())
		return false
	}
	appwin.ShowOverlay(win)
	w.win = win
	return true
}

// Place implements notch.Panel.
func (w *window) Place(r notch.Rect) {
	w.with(func(win application.Window) {
		application.InvokeSync(func() { place(win.NativeWindow(), r) })
	})
}

// SetInteractive implements notch.Panel.
func (w *window) SetInteractive(on bool) {
	w.with(func(win application.Window) { win.SetIgnoreMouseEvents(!on) })
}

// SetKeyboard implements notch.Panel.
func (w *window) SetKeyboard(on bool) {
	w.with(func(win application.Window) {
		application.InvokeSync(func() { setKeyboard(win.NativeWindow(), on) })
	})
}

// Render implements notch.Panel.
func (w *window) Render(s notch.Snapshot) {
	w.with(func(win application.Window) { send(win, SnapshotEvent, s) })
}

// Hover implements notch.Panel. Only the latest place is sent when moves come
// faster than they go out.
func (w *window) Hover(p notch.Point, on bool) {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.pointer = Pointer{X: p.X, Y: p.Y, On: on}
	if w.queued {
		return
	}
	w.queued = true
	w.with(func(win application.Window) {
		w.mu.Lock()
		at := w.pointer
		w.queued = false
		w.mu.Unlock()
		send(win, PointerEvent, at)
	})
}

// Close implements notch.Panel.
func (w *window) Close() {
	w.ops.do(func() {
		w.closed = true
		if w.win != nil {
			w.win.Close()
			w.win = nil
		}
	})
}

// send reaches this window's page alone; an ordinary event goes to them all.
func send(win application.Window, name string, data any) {
	win.DispatchWailsEvent(&application.CustomEvent{Name: name, Data: data})
}
