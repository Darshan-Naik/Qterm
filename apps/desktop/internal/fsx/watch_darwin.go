//go:build darwin

package fsx

/*
#cgo LDFLAGS: -framework CoreServices
#include <CoreServices/CoreServices.h>
#include <stdint.h>
#include <stdlib.h>

FSEventStreamRef qtermStartFSEvents(const char *rootPath, uintptr_t handle);
void qtermStopFSEvents(FSEventStreamRef stream);
*/
import "C"

import (
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"unsafe"
)

type watchHandle struct {
	root string
	cb   func(relPath string)
}

var (
	watcherSeq atomic.Uintptr
	watcherMu  sync.RWMutex
	watchers   = map[uintptr]watchHandle{}
)

//export qtermFSEventCallback
func qtermFSEventCallback(handle C.uintptr_t, cpath *C.char) {
	if cpath == nil {
		return
	}
	watcherMu.RLock()
	h, ok := watchers[uintptr(handle)]
	watcherMu.RUnlock()
	if !ok {
		return
	}
	abs := filepath.Clean(C.GoString(cpath))
	rel := ""
	if abs == h.root {
		rel = ""
	} else if strings.HasPrefix(abs, h.root+string(filepath.Separator)) {
		rel = filepath.ToSlash(abs[len(h.root)+1:])
	} else {
		rel = filepath.ToSlash(abs)
	}
	h.cb(rel)
}

type darwinWatcher struct {
	id     uintptr
	stream C.FSEventStreamRef
	once   sync.Once
}

func (w *darwinWatcher) Close() {
	w.once.Do(func() {
		watcherMu.Lock()
		delete(watchers, w.id)
		watcherMu.Unlock()
		C.qtermStopFSEvents(w.stream)
	})
}

func startProjectWatcher(projectPath string, onEvent func(relPath string)) projectWatcher {
	clean := filepath.Clean(projectPath)
	if resolved, err := filepath.EvalSymlinks(clean); err == nil {
		clean = resolved
	}
	id := watcherSeq.Add(1)
	watcherMu.Lock()
	watchers[id] = watchHandle{root: clean, cb: onEvent}
	watcherMu.Unlock()

	cRoot := C.CString(clean)
	defer C.free(unsafe.Pointer(cRoot))

	stream := C.qtermStartFSEvents(cRoot, C.uintptr_t(id))
	if stream == nil {
		watcherMu.Lock()
		delete(watchers, id)
		watcherMu.Unlock()
		return nil
	}
	return &darwinWatcher{id: id, stream: stream}
}
