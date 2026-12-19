//go:build darwin

package sysperm

/*
#cgo CFLAGS: -x objective-c
#cgo LDFLAGS: -framework Foundation
#import <Foundation/Foundation.h>
#include <stdlib.h>
#include <string.h>

static char *qtermMainBundleID(void) {
	@autoreleasepool {
		NSString *bid = [[NSBundle mainBundle] bundleIdentifier];
		if (bid == nil || [bid length] == 0) {
			return NULL;
		}
		const char *utf8 = [bid UTF8String];
		if (utf8 == NULL) {
			return NULL;
		}
		return strdup(utf8);
	}
}
*/
import "C"
import (
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"unsafe"

	"qterm/internal/appmode"
)

const tccGrantsFilename = "tcc-grants.json"

var trackedTCCServices = []TCCService{
	TCCAccessibility,
	TCCScreenCapture,
	TCCMicrophone,
	TCCCamera,
	TCCSpeechRecognition,
}

type tccStore struct {
	mu         sync.Mutex
	dataDir    string
	appVersion string
	grants     map[TCCService]string
	loaded     bool
	bundleIDFn func() string
	resetFn    func(service TCCService, bundleID string) error
}

var defaultTCC = &tccStore{
	bundleIDFn: readBundleID,
	resetFn:    execTCCUtilReset,
}

func readBundleID() string {
	if cstr := C.qtermMainBundleID(); cstr != nil {
		defer C.free(unsafe.Pointer(cstr))
		if id := strings.TrimSpace(C.GoString(cstr)); id != "" {
			return id
		}
	}
	if appmode.IsDev {
		return "com.darshannaik.qterm.dev"
	}
	return "com.darshannaik.qterm"
}

func execTCCUtilReset(service TCCService, bundleID string) error {
	if service == "" || bundleID == "" {
		return nil
	}
	return exec.Command("/usr/bin/tccutil", "reset", string(service), bundleID).Run()
}

// ConfigureTCC sets the data directory and app version used to detect stale
// ad-hoc-signed TCC entries after app updates.
func ConfigureTCC(dataDir, appVersion string) {
	defaultTCC.configure(dataDir, appVersion)
}

// NoteTCCGrant records whether a TCC service is currently granted on the running version.
func NoteTCCGrant(service TCCService, granted bool) {
	defaultTCC.note(service, granted)
}

// ResetTCC runs `tccutil reset <service> <bundleID>` and removes the tracked entry.
func ResetTCC(service TCCService) error {
	return defaultTCC.reset(service)
}

// ClearStaleTCC checks grants recorded under earlier app versions; any that are
// now denied are reset so macOS prompts afresh instead of keeping a dead entry.
func ClearStaleTCC(speechGranted func() bool) {
	snap := Get()
	isGranted := func(svc TCCService) bool {
		switch svc {
		case TCCAccessibility:
			return snap.Accessibility == Granted
		case TCCScreenCapture:
			return snap.ScreenRecording == Granted
		case TCCMicrophone:
			return snap.Microphone == Granted
		case TCCCamera:
			return snap.Camera == Granted
		case TCCSpeechRecognition:
			if speechGranted != nil {
				return speechGranted()
			}
			return false
		default:
			return false
		}
	}
	defaultTCC.clearStale(isGranted)
}

func (s *tccStore) configure(dataDir, appVersion string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.dataDir = strings.TrimSpace(dataDir)
	s.appVersion = strings.TrimSpace(appVersion)
	s.grants = nil
	s.loaded = false
}

func (s *tccStore) filePathLocked() string {
	if s.dataDir == "" {
		return ""
	}
	return filepath.Join(s.dataDir, tccGrantsFilename)
}

func (s *tccStore) loadLocked() map[TCCService]string {
	if s.loaded {
		return s.grants
	}
	s.grants = map[TCCService]string{}
	s.loaded = true
	path := s.filePathLocked()
	if path == "" {
		return s.grants
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return s.grants
	}
	var raw map[string]string
	if json.Unmarshal(data, &raw) != nil {
		return s.grants
	}
	for k, v := range raw {
		if k != "" && v != "" {
			s.grants[TCCService(k)] = v
		}
	}
	return s.grants
}

func (s *tccStore) saveLocked() {
	path := s.filePathLocked()
	if path == "" {
		return
	}
	_ = os.MkdirAll(filepath.Dir(path), 0o755)
	data, err := json.MarshalIndent(s.grants, "", "  ")
	if err != nil {
		return
	}
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, data, 0o644); err != nil {
		return
	}
	_ = os.Rename(tmp, path)
}

// note records a reading for service on the running app version. If a service
// is denied on the same version that recorded it, the user explicitly revoked
// it, so forget it and do not reset it after future updates.
func (s *tccStore) note(service TCCService, granted bool) {
	if service == "" {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.dataDir == "" || s.appVersion == "" {
		return
	}
	all := s.loadLocked()
	if granted {
		if all[service] == s.appVersion {
			return
		}
		all[service] = s.appVersion
		s.saveLocked()
		return
	}
	if all[service] != s.appVersion {
		return
	}
	delete(all, service)
	s.saveLocked()
}

func (s *tccStore) reset(service TCCService) error {
	if service == "" {
		return nil
	}
	s.mu.Lock()
	bundleIDFn := s.bundleIDFn
	resetFn := s.resetFn
	s.mu.Unlock()

	if bundleIDFn == nil {
		bundleIDFn = readBundleID
	}
	if resetFn == nil {
		resetFn = execTCCUtilReset
	}
	err := resetFn(service, bundleIDFn())

	s.mu.Lock()
	defer s.mu.Unlock()
	if s.dataDir != "" {
		all := s.loadLocked()
		if _, exists := all[service]; exists {
			delete(all, service)
			s.saveLocked()
		}
	}
	return err
}

func (s *tccStore) clearStale(isGranted func(TCCService) bool) {
	s.mu.Lock()
	if s.dataDir == "" || s.appVersion == "" {
		s.mu.Unlock()
		return
	}
	current := s.appVersion
	all := s.loadLocked()
	var earlier []TCCService
	for _, svc := range trackedTCCServices {
		if recorded, ok := all[svc]; ok && recorded != "" && recorded != current {
			earlier = append(earlier, svc)
		}
	}
	s.mu.Unlock()

	for _, svc := range earlier {
		if isGranted(svc) {
			s.note(svc, true)
			continue
		}
		_ = s.reset(svc)
	}
}

// AppBundleID is the running app's bundle identifier.
func AppBundleID() string { return readBundleID() }
