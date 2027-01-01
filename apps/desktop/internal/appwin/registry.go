//go:build !engine

package appwin

import (
	"fmt"
	"sync"

	"github.com/wailsapp/wails/v3/pkg/application"
)

// Registry is a thin named-window helper on top of Wails v3.
// It reuses an existing window with the same Name instead of opening duplicates.
type Registry struct {
	mu  sync.Mutex
	app *application.App
}

// New wraps the Wails application for named-window helpers.
func New(app *application.App) *Registry {
	if app == nil {
		panic("appwin: application is required")
	}
	return &Registry{app: app}
}

// Get returns a live window by stable name.
func (r *Registry) Get(name string) (application.Window, bool) {
	if r == nil || r.app == nil || name == "" {
		return nil, false
	}
	return r.app.Window.GetByName(name)
}

// Ensure returns the named window, creating it with opts when missing.
// opts.Name must be set and is the lookup key.
func (r *Registry) Ensure(opts application.WebviewWindowOptions) (application.Window, error) {
	if r == nil || r.app == nil {
		return nil, fmt.Errorf("window registry is not ready")
	}
	if opts.Name == "" {
		return nil, fmt.Errorf("window name is required")
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	if w, ok := r.app.Window.GetByName(opts.Name); ok && w != nil {
		return w, nil
	}
	return r.app.Window.NewWithOptions(opts), nil
}

// Show focuses an existing named window.
func (r *Registry) Show(name string) bool {
	w, ok := r.Get(name)
	if !ok || w == nil {
		return false
	}
	w.Show()
	w.UnMinimise()
	w.Focus()
	return true
}

// Hide hides an existing named window.
func (r *Registry) Hide(name string) bool {
	w, ok := r.Get(name)
	if !ok || w == nil {
		return false
	}
	w.Hide()
	return true
}

// Close closes and drops an existing named window.
func (r *Registry) Close(name string) bool {
	w, ok := r.Get(name)
	if !ok || w == nil {
		return false
	}
	w.Close()
	return true
}

// Main is a convenience for the primary workspace window.
func (r *Registry) Main() (application.Window, bool) {
	return r.Get(Main)
}
