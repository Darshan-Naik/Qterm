// Carbon hotkey helpers. Kept out of the Go //export preamble because cgo
// copies that preamble into two C files and duplicate symbols fail the
// Wails macOS link (see cmd/cgo: definitions vs declarations).
#include <Carbon/Carbon.h>
#include <stdint.h>

extern void qtermHotkeyFired(uint32_t id);

static EventHandlerRef qtermHotKeyHandlerRef = NULL;
static EventHotKeyRef qtermHotKeyRefs[8];
static int qtermHotKeySlots = 8;

static OSStatus qtermHotKeyHandler(EventHandlerCallRef next, EventRef event, void *userData) {
	(void)next;
	(void)userData;
	EventHotKeyID hid;
	if (GetEventParameter(event, kEventParamDirectObject, typeEventHotKeyID, NULL, sizeof(hid), NULL, &hid) == noErr) {
		qtermHotkeyFired(hid.id);
	}
	return noErr;
}

int qtermRegisterHotKeyID(uint32_t id, uint32_t keyCode, uint32_t modifiers) {
	if (id == 0 || id > (uint32_t)qtermHotKeySlots) {
		return (int)paramErr;
	}
	int idx = (int)id - 1;
	if (qtermHotKeyRefs[idx]) {
		UnregisterEventHotKey(qtermHotKeyRefs[idx]);
		qtermHotKeyRefs[idx] = NULL;
	}
	if (qtermHotKeyHandlerRef == NULL) {
		EventTypeSpec spec = {kEventClassKeyboard, kEventHotKeyPressed};
		InstallApplicationEventHandler(NewEventHandlerUPP(qtermHotKeyHandler), 1, &spec, NULL, &qtermHotKeyHandlerRef);
	}
	EventHotKeyID hid;
	hid.signature = 'QTRM';
	hid.id = id;
	OSStatus err = RegisterEventHotKey(keyCode, modifiers, hid, GetApplicationEventTarget(), 0, &qtermHotKeyRefs[idx]);
	return (int)err;
}

void qtermUnregisterHotKeyID(uint32_t id) {
	if (id == 0 || id > (uint32_t)qtermHotKeySlots) {
		return;
	}
	int idx = (int)id - 1;
	if (qtermHotKeyRefs[idx]) {
		UnregisterEventHotKey(qtermHotKeyRefs[idx]);
		qtermHotKeyRefs[idx] = NULL;
	}
}

void qtermUnregisterAllHotKeys(void) {
	for (int i = 0; i < qtermHotKeySlots; i++) {
		if (qtermHotKeyRefs[i]) {
			UnregisterEventHotKey(qtermHotKeyRefs[i]);
			qtermHotKeyRefs[i] = NULL;
		}
	}
}
