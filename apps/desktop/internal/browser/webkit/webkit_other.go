//go:build !darwin

package webkit

import (
	"encoding/json"
	"errors"
	"time"
	"unsafe"
)

var errUnsupported = errors.New("The built-in browser is only available on macOS.")

// Supported reports whether tabs can be shown as native views in the panel.
func Supported() bool { return false }

func SetHandler(Handler)                      {}
func SetHost(unsafe.Pointer)                  {}
func Create(string, string, string)           {}
func Show(string, Rect)                       {}
func Hide(string)                             {}
func HideAll()                                {}
func Load(string, string)                     {}
func Run(string, Command)                     {}
func Destroy(string)                          {}
func SetZoom(string, float64)                 {}
func SetUserAgent(string, string)             {}
func PopOut(string, string)                   {}
func Dock(string)                             {}
func Find(string, string, bool) (bool, error) { return false, errUnsupported }

func Eval(string, string, bool, time.Duration) (json.RawMessage, error) {
	return nil, errUnsupported
}

func Snapshot(string, string, *Rect, time.Duration) error { return errUnsupported }
