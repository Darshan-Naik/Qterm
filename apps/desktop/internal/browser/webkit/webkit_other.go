//go:build !darwin || engine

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
func Create(string, string, string, string)   {}
func Show(string, string, Rect)               {}
func Hide(string)                             {}
func HideAll()                                {}
func Hold(string, bool)                       {}
func Load(string, string)                     {}
func Run(string, Command)                     {}
func Destroy(string)                          {}
func SetZoom(string, float64)                 {}
func SetUserAgent(string, string)             {}
func PopOut(string, string)                   {}
func Dock(string)                             {}
func Find(string, string, bool) (bool, error) { return false, errUnsupported }

// PasswordHandler receives the password script's messages.
type PasswordHandler func(tabID, origin, raw string)

func SetPasswordScript(string, PasswordHandler) {}
func PasswordEval(string, string)               {}

func Eval(string, string, bool, time.Duration) (json.RawMessage, error) {
	return nil, errUnsupported
}

func Snapshot(string, string, *Rect, time.Duration) error { return errUnsupported }

func SnapshotAll(string, string, time.Duration) error { return errUnsupported }

func Size(string, int, int) {}
func ShowAgent(string, any) {}

type Cookie struct {
	Name       string  `json:"name"`
	Value      string  `json:"value"`
	Domain     string  `json:"domain"`
	Path       string  `json:"path"`
	Secure     bool    `json:"secure"`
	HTTPOnly   bool    `json:"httpOnly"`
	SameSite   string  `json:"sameSite,omitempty"`
	ExpiresSec float64 `json:"expiresSec,omitempty"`
	HasExpires bool    `json:"hasExpires"`
}

type CookieSetResult struct {
	Imported int `json:"imported"`
	Skipped  int `json:"skipped"`
}

type LoadedExtension struct {
	ID         string `json:"id"`
	BaseURL    string `json:"baseUrl"`
	OptionsURL string `json:"optionsUrl,omitempty"`
}

func SetCookies([]Cookie, time.Duration) (CookieSetResult, error) {
	return CookieSetResult{}, errUnsupported
}

func ClearSiteData(string, time.Duration) error { return errUnsupported }

func ExtensionsSupported() bool { return false }

func LoadExtension(string, string, string, time.Duration) (LoadedExtension, error) {
	return LoadedExtension{}, errUnsupported
}

func UnloadExtension(string) {}

func OpenExtensionPage(string, string, string, time.Duration) error { return errUnsupported }
func OpenDevTools(string)                                           {}
func ToggleAppDevTools(unsafe.Pointer)                              {}
