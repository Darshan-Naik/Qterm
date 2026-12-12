//go:build darwin

// C bodies live in hotkey_darwin.c. Keep this preamble declarations-only:
// cgo copies it twice when //export is used, and Wails binding gen links both.
package globhotkey

/*
#cgo LDFLAGS: -framework Carbon
#include <stdint.h>

int qtermRegisterHotKeyID(uint32_t id, uint32_t keyCode, uint32_t modifiers);
void qtermUnregisterHotKeyID(uint32_t id);
void qtermUnregisterAllHotKeys(void);
*/
import "C"
import (
	"fmt"
	"sync"

	"qterm/internal/config"
)

var (
	handlerMu sync.Mutex
	handlers  = map[uint32]Handler{}
)

//export qtermHotkeyFired
func qtermHotkeyFired(id C.uint32_t) {
	handlerMu.Lock()
	h := handlers[uint32(id)]
	handlerMu.Unlock()
	if h != nil {
		h()
	}
}

func slotID(id string) (uint32, bool) {
	switch id {
	case IDVisor:
		return 1, true
	case IDQuickEntry:
		return 2, true
	case IDBots:
		return 3, true
	default:
		return 0, false
	}
}

func registerNamed(id string, c config.KeyChord, h Handler) error {
	slot, ok := slotID(id)
	if !ok {
		return fmt.Errorf("unknown hotkey id %q", id)
	}
	key, mods, ok := carbon(c)
	if !ok {
		return fmt.Errorf("hotkey needs a modifier and a known key")
	}
	handlerMu.Lock()
	handlers[slot] = h
	handlerMu.Unlock()
	if st := C.qtermRegisterHotKeyID(C.uint32_t(slot), C.uint32_t(key), C.uint32_t(mods)); st != 0 {
		return fmt.Errorf("register hotkey: %d", int(st))
	}
	return nil
}

func unregisterNamed(id string) {
	slot, ok := slotID(id)
	if !ok {
		return
	}
	C.qtermUnregisterHotKeyID(C.uint32_t(slot))
	handlerMu.Lock()
	delete(handlers, slot)
	handlerMu.Unlock()
}

func unregisterAll() {
	C.qtermUnregisterAllHotKeys()
	handlerMu.Lock()
	handlers = map[uint32]Handler{}
	handlerMu.Unlock()
}
