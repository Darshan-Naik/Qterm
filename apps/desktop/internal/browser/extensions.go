package browser

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"

	"qterm/internal/browser/webkit"
)

// BrowserExtensionSource identifies where a browser extension came from.
type BrowserExtensionSource string

const (
	ExtSourceStore    BrowserExtensionSource = "store"
	ExtSourceBrowser  BrowserExtensionSource = "browser"
	ExtSourceUnpacked BrowserExtensionSource = "unpacked"
)

type extRecord struct {
	Key         string                 `json:"key"`
	Path        string                 `json:"path"`
	Source      BrowserExtensionSource `json:"source"`
	SourceLabel string                 `json:"sourceLabel,omitempty"`
	SourceID    string                 `json:"sourceId,omitempty"`
	Enabled     bool                   `json:"enabled"`
	InstalledAt int64                  `json:"installedAt"`
}

// BrowserExtension is the UI view of one installed browser extension.
type BrowserExtension struct {
	Key         string                 `json:"key"`
	ID          string                 `json:"id,omitempty"`
	Name        string                 `json:"name"`
	Version     string                 `json:"version"`
	Description string                 `json:"description,omitempty"`
	Icon        string                 `json:"icon,omitempty"`
	Source      BrowserExtensionSource `json:"source"`
	SourceLabel string                 `json:"sourceLabel"`
	Path        string                 `json:"path"`
	Enabled     bool                   `json:"enabled"`
	Loaded      bool                   `json:"loaded"`
	Error       string                 `json:"error,omitempty"`
	OptionsURL  string                 `json:"optionsUrl,omitempty"`
	PopupURL    string                 `json:"popupUrl,omitempty"`
	Unsupported []string               `json:"unsupported,omitempty"`
}

// ExtensionInstallResult is returned when installing, importing, or loading an extension.
type ExtensionInstallResult struct {
	OK        bool              `json:"ok"`
	Extension *BrowserExtension `json:"extension,omitempty"`
	Error     string            `json:"error,omitempty"`
}

type extManifest struct {
	Name          string            `json:"name"`
	Version       string            `json:"version"`
	Description   string            `json:"description"`
	DefaultLocale string            `json:"default_locale"`
	Icons         map[string]string `json:"icons"`
	OptionsPage   string            `json:"options_page"`
	OptionsUI     *struct {
		Page string `json:"page"`
	} `json:"options_ui"`
	Action *struct {
		DefaultPopup string `json:"default_popup"`
	} `json:"action"`
	BrowserAction *struct {
		DefaultPopup string `json:"default_popup"`
	} `json:"browser_action"`
	Theme       any   `json:"theme"`
	App         any   `json:"app"`
	Permissions []any `json:"permissions"`
}

// extRuntime abstracts WebKit's extension controller so unit tests don't need an AppKit loop.
type extRuntime interface {
	Supported() bool
	Load(key, dirPath, uniqueID string, timeout time.Duration) (webkit.LoadedExtension, error)
	Unload(key string)
	OpenPage(key, pageURL, title string, timeout time.Duration) error
}

type webkitExtRuntime struct{}

func (webkitExtRuntime) Supported() bool { return webkit.ExtensionsSupported() }
func (webkitExtRuntime) Load(key, dirPath, uniqueID string, timeout time.Duration) (webkit.LoadedExtension, error) {
	return webkit.LoadExtension(key, dirPath, uniqueID, timeout)
}
func (webkitExtRuntime) Unload(key string) { webkit.UnloadExtension(key) }
func (webkitExtRuntime) OpenPage(key, pageURL, title string, timeout time.Duration) error {
	return webkit.OpenExtensionPage(key, pageURL, title, timeout)
}

// ExtensionManager installs, persists, and loads WebExtensions into WebKit.
type ExtensionManager struct {
	mu      sync.Mutex
	rootDir string
	rt      extRuntime
	records []extRecord
	loaded  map[string]webkit.LoadedExtension
	errors  map[string]string
}

const maxExtIconBytes = 256 * 1024

var (
	storeIDInURLRe = regexp.MustCompile(`(?:^|[/?=])([a-p]{32})(?:$|[/?#&])`)
	msgTokenRe     = regexp.MustCompile(`^__MSG_(\w+)__$`)
)

type unsupportedRule struct {
	pattern *regexp.Regexp
	label   string
}

var unsupportedPermissionRules = []unsupportedRule{
	{regexp.MustCompile(`^identity(\.|$)`), "Chrome sign-in"},
	{regexp.MustCompile(`^enterprise\.`), "enterprise device management"},
	{regexp.MustCompile(`^gcm$`), "Chrome push messaging"},
	{regexp.MustCompile(`^(platformKeys|certificateProvider)$`), "device certificates"},
	{regexp.MustCompile(`^offscreen$`), "offscreen documents"},
	{regexp.MustCompile(`^sidePanel$`), "a side panel"},
	{regexp.MustCompile(`^(downloads|bookmarks|history|tabGroups)$`), "Chrome downloads, bookmarks or history"},
}

// NewExtensionManager creates a manager backed by <dataDir>/browser-extensions.
func NewExtensionManager(dataDir string) *ExtensionManager {
	em := &ExtensionManager{
		rootDir: filepath.Join(dataDir, "browser-extensions"),
		rt:      webkitExtRuntime{},
		loaded:  make(map[string]webkit.LoadedExtension),
		errors:  make(map[string]string),
	}
	em.loadIndex()
	return em
}

func (em *ExtensionManager) indexPath() string {
	return filepath.Join(em.rootDir, "extensions.json")
}

func (em *ExtensionManager) loadIndex() {
	raw, err := os.ReadFile(em.indexPath())
	if err != nil {
		return
	}
	var list []extRecord
	if json.Unmarshal(raw, &list) != nil {
		return
	}
	for _, r := range list {
		if r.Key == "" || r.Path == "" {
			continue
		}
		if r.Source != ExtSourceStore && r.Source != ExtSourceBrowser && r.Source != ExtSourceUnpacked {
			r.Source = ExtSourceUnpacked
		}
		em.records = append(em.records, r)
	}
}

func (em *ExtensionManager) saveIndexLocked() error {
	if err := os.MkdirAll(em.rootDir, 0o700); err != nil {
		return err
	}
	data, err := json.MarshalIndent(em.records, "", "  ")
	if err != nil {
		return err
	}
	tmp := em.indexPath() + ".tmp"
	if err := os.WriteFile(tmp, data, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, em.indexPath())
}

// Init loads every enabled extension into WebKit's shared controller.
func (em *ExtensionManager) Init() {
	if !em.rt.Supported() {
		return
	}
	em.mu.Lock()
	list := append([]extRecord(nil), em.records...)
	em.mu.Unlock()
	for _, r := range list {
		if r.Enabled {
			em.loadOne(r)
		}
	}
}

func (em *ExtensionManager) loadOne(r extRecord) {
	if _, err := os.Stat(filepath.Join(r.Path, "manifest.json")); err != nil {
		em.mu.Lock()
		delete(em.loaded, r.Key)
		em.errors[r.Key] = "Its folder is gone, or has no manifest.json."
		em.mu.Unlock()
		return
	}
	if !em.rt.Supported() {
		em.mu.Lock()
		delete(em.loaded, r.Key)
		em.errors[r.Key] = "Browser extensions require macOS 15.4 or newer."
		em.mu.Unlock()
		return
	}
	uid := r.SourceID
	if uid == "" {
		uid = r.Key
	}
	loaded, err := em.rt.Load(r.Key, r.Path, uid, 10*time.Second)
	em.mu.Lock()
	defer em.mu.Unlock()
	if err != nil {
		delete(em.loaded, r.Key)
		em.errors[r.Key] = err.Error()
		return
	}
	delete(em.errors, r.Key)
	em.loaded[r.Key] = loaded
}

// List returns all installed extensions sorted alphabetically.
func (em *ExtensionManager) List() []BrowserExtension {
	em.mu.Lock()
	defer em.mu.Unlock()
	out := make([]BrowserExtension, 0, len(em.records))
	for _, r := range em.records {
		out = append(out, em.describeLocked(r))
	}
	sort.Slice(out, func(i, j int) bool {
		return strings.ToLower(out[i].Name) < strings.ToLower(out[j].Name)
	})
	return out
}

func (em *ExtensionManager) describeLocked(r extRecord) BrowserExtension {
	manifest := readExtManifest(r.Path)
	loaded, isLoaded := em.loaded[r.Key]
	var id, baseURL, optionsURL, popupURL string
	if isLoaded {
		id = loaded.ID
		baseURL = loaded.BaseURL
		optionsURL = loaded.OptionsURL
	}
	if optionsURL == "" && baseURL != "" && manifest != nil {
		page := manifest.OptionsPage
		if manifest.OptionsUI != nil && manifest.OptionsUI.Page != "" {
			page = manifest.OptionsUI.Page
		}
		optionsURL = resolveExtPageURL(baseURL, page)
	}
	if baseURL != "" && manifest != nil {
		var popup string
		if manifest.Action != nil && manifest.Action.DefaultPopup != "" {
			popup = manifest.Action.DefaultPopup
		} else if manifest.BrowserAction != nil && manifest.BrowserAction.DefaultPopup != "" {
			popup = manifest.BrowserAction.DefaultPopup
		}
		popupURL = resolveExtPageURL(baseURL, popup)
	}
	name := "Unnamed extension"
	var version, desc, icon string
	var unsupported []string
	if manifest != nil {
		if n := localizeExtText(r.Path, manifest, manifest.Name); n != "" {
			name = n
		}
		version = manifest.Version
		desc = localizeExtText(r.Path, manifest, manifest.Description)
		icon = readExtIconDataURL(r.Path, manifest)
		unsupported = unsupportedExtFeatures(manifest)
	}
	srcLabel := r.SourceLabel
	if srcLabel == "" {
		switch r.Source {
		case ExtSourceStore:
			srcLabel = "Web Store"
		case ExtSourceBrowser:
			srcLabel = "Imported"
		default:
			srcLabel = "Unpacked"
		}
	}
	var errMsg string
	if r.Enabled {
		errMsg = em.errors[r.Key]
	}
	return BrowserExtension{
		Key:         r.Key,
		ID:          id,
		Name:        name,
		Version:     version,
		Description: desc,
		Icon:        icon,
		Source:      r.Source,
		SourceLabel: srcLabel,
		Path:        r.Path,
		Enabled:     r.Enabled,
		Loaded:      isLoaded,
		Error:       errMsg,
		OptionsURL:  optionsURL,
		PopupURL:    popupURL,
		Unsupported: unsupported,
	}
}

func resolveExtPageURL(base, rel string) string {
	rel = strings.TrimSpace(strings.TrimPrefix(rel, "/"))
	if base == "" || rel == "" {
		return ""
	}
	b, err := url.Parse(base)
	if err != nil {
		return ""
	}
	r, err := url.Parse(rel)
	if err != nil {
		return ""
	}
	return b.ResolveReference(r).String()
}

func readExtManifest(dir string) *extManifest {
	raw, err := os.ReadFile(filepath.Join(dir, "manifest.json"))
	if err != nil {
		return nil
	}
	// Strip UTF-8 BOM if present.
	raw = bytes.TrimPrefix(raw, []byte{0xEF, 0xBB, 0xBF})
	var m extManifest
	if json.Unmarshal(raw, &m) != nil {
		return nil
	}
	return &m
}

func localizeExtText(dir string, m *extManifest, text string) string {
	if text == "" {
		return ""
	}
	match := msgTokenRe.FindStringSubmatch(text)
	if len(match) != 2 {
		return text
	}
	wanted := strings.ToLower(match[1])
	locales := []string{}
	if m != nil && m.DefaultLocale != "" {
		locales = append(locales, m.DefaultLocale)
	}
	locales = append(locales, "en", "en_US")
	for _, loc := range locales {
		raw, err := os.ReadFile(filepath.Join(dir, "_locales", loc, "messages.json"))
		if err != nil {
			continue
		}
		raw = bytes.TrimPrefix(raw, []byte{0xEF, 0xBB, 0xBF})
		var msgs map[string]struct {
			Message string `json:"message"`
		}
		if json.Unmarshal(raw, &msgs) != nil {
			continue
		}
		for k, v := range msgs {
			if strings.ToLower(k) == wanted && v.Message != "" {
				return v.Message
			}
		}
	}
	return text
}

func readExtIconDataURL(dir string, m *extManifest) string {
	if m == nil || len(m.Icons) == 0 {
		return ""
	}
	var sizes []int
	for k := range m.Icons {
		if n, err := strconv.Atoi(k); err == nil && n > 0 {
			sizes = append(sizes, n)
		}
	}
	if len(sizes) == 0 {
		return ""
	}
	sort.Ints(sizes)
	chosen := sizes[len(sizes)-1]
	for _, s := range sizes {
		if s >= 32 {
			chosen = s
			break
		}
	}
	rel := strings.TrimPrefix(m.Icons[strconv.Itoa(chosen)], "/")
	absDir, err := filepath.Abs(dir)
	if err != nil {
		return ""
	}
	iconPath := filepath.Clean(filepath.Join(absDir, rel))
	if !strings.HasPrefix(iconPath, absDir+string(filepath.Separator)) {
		return ""
	}
	var mime string
	switch strings.ToLower(filepath.Ext(iconPath)) {
	case ".png":
		mime = "image/png"
	case ".svg":
		mime = "image/svg+xml"
	case ".jpg", ".jpeg":
		mime = "image/jpeg"
	case ".webp":
		mime = "image/webp"
	default:
		return ""
	}
	info, err := os.Stat(iconPath)
	if err != nil || info.IsDir() || info.Size() > maxExtIconBytes {
		return ""
	}
	data, err := os.ReadFile(iconPath)
	if err != nil {
		return ""
	}
	return "data:" + mime + ";base64," + base64.StdEncoding.EncodeToString(data)
}

func unsupportedExtFeatures(m *extManifest) []string {
	if m == nil || len(m.Permissions) == 0 {
		return nil
	}
	seen := map[string]struct{}{}
	var out []string
	for _, p := range m.Permissions {
		s, ok := p.(string)
		if !ok {
			continue
		}
		for _, rule := range unsupportedPermissionRules {
			if rule.pattern.MatchString(s) {
				if _, dup := seen[rule.label]; !dup {
					seen[rule.label] = struct{}{}
					out = append(out, rule.label)
				}
			}
		}
	}
	return out
}

// ParseStoreExtensionID extracts a 32-character Chrome Web Store extension ID
// from either a bare ID or a Web Store URL.
func ParseStoreExtensionID(input string) string {
	text := strings.TrimSpace(input)
	if extensionIDRe.MatchString(text) {
		return text
	}
	m := storeIDInURLRe.FindStringSubmatch(text)
	if len(m) == 2 {
		return m[1]
	}
	return ""
}

// ZipOfCRX strips the CRX2 or CRX3 header and returns the embedded ZIP bytes.
func ZipOfCRX(crx []byte) ([]byte, error) {
	if len(crx) < 4 {
		return nil, fmt.Errorf("The Web Store didn't send an extension package.")
	}
	if string(crx[:4]) != "Cr24" {
		if len(crx) >= 2 && string(crx[:2]) == "PK" {
			return crx, nil
		}
		return nil, fmt.Errorf("The Web Store didn't send an extension package.")
	}
	if len(crx) < 12 {
		return nil, fmt.Errorf("Extension package header is truncated.")
	}
	ver := binary.LittleEndian.Uint32(crx[4:8])
	switch ver {
	case 3:
		hdrLen := int(binary.LittleEndian.Uint32(crx[8:12]))
		off := 12 + hdrLen
		if off > len(crx) {
			return nil, fmt.Errorf("Extension package header is invalid.")
		}
		return crx[off:], nil
	case 2:
		if len(crx) < 16 {
			return nil, fmt.Errorf("Extension package header is truncated.")
		}
		keyLen := int(binary.LittleEndian.Uint32(crx[8:12]))
		sigLen := int(binary.LittleEndian.Uint32(crx[12:16]))
		off := 16 + keyLen + sigLen
		if off > len(crx) {
			return nil, fmt.Errorf("Extension package header is invalid.")
		}
		return crx[off:], nil
	default:
		return nil, fmt.Errorf("Unknown extension package format (CRX%d).", ver)
	}
}

const (
	maxBrowserExtZipBytes = 128 * 1024 * 1024
	maxBrowserExtZipFiles = 5000
)

func extractZipSafe(zipBytes []byte, destDir string) error {
	zr, err := zip.NewReader(bytes.NewReader(zipBytes), int64(len(zipBytes)))
	if err != nil {
		return fmt.Errorf("Couldn't unpack the extension archive: %w", err)
	}
	if len(zr.File) > maxBrowserExtZipFiles {
		return fmt.Errorf("Extension archive contains too many files")
	}
	cleanDest := filepath.Clean(destDir) + string(filepath.Separator)
	var totalBytes int64
	for _, f := range zr.File {
		if f.Mode()&os.ModeSymlink != 0 {
			continue
		}
		name := strings.TrimPrefix(filepath.ToSlash(f.Name), "/")
		if name == "" || strings.HasPrefix(name, "_metadata/") || name == "_metadata" {
			continue
		}
		target := filepath.Clean(filepath.Join(destDir, filepath.FromSlash(name)))
		if !strings.HasPrefix(target, cleanDest) {
			continue
		}
		if f.FileInfo().IsDir() {
			if err := os.MkdirAll(target, 0o700); err != nil {
				return err
			}
			continue
		}
		if err := os.MkdirAll(filepath.Dir(target), 0o700); err != nil {
			return err
		}
		rc, err := f.Open()
		if err != nil {
			return err
		}
		out, err := os.OpenFile(target, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o600)
		if err != nil {
			_ = rc.Close()
			return err
		}
		remaining := maxBrowserExtZipBytes - totalBytes
		perFile := int64(64 * 1024 * 1024)
		if remaining < perFile {
			perFile = remaining
		}
		n, copyErr := io.Copy(out, io.LimitReader(rc, perFile+1))
		_ = out.Close()
		_ = rc.Close()
		if copyErr != nil {
			return copyErr
		}
		totalBytes += n
		if totalBytes > maxBrowserExtZipBytes {
			return fmt.Errorf("Extension archive exceeds %d MB unpacked limit", maxBrowserExtZipBytes/(1024*1024))
		}
	}
	return nil
}

func copyExtensionDir(from, to string) error {
	absFrom, err := filepath.Abs(from)
	if err != nil {
		return err
	}
	metaDir := filepath.Join(absFrom, "_metadata")
	return filepath.WalkDir(absFrom, func(p string, d os.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		if p == metaDir || strings.HasPrefix(p, metaDir+string(filepath.Separator)) {
			if d.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		rel, err := filepath.Rel(absFrom, p)
		if err != nil {
			return err
		}
		dst := filepath.Join(to, rel)
		if d.IsDir() {
			return os.MkdirAll(dst, 0o700)
		}
		if d.Type()&os.ModeSymlink != 0 {
			return nil
		}
		if err := os.MkdirAll(filepath.Dir(dst), 0o700); err != nil {
			return err
		}
		return copyFile(p, dst)
	})
}

func (em *ExtensionManager) dropMatching(match func(extRecord) bool) {
	em.mu.Lock()
	var keys []string
	for _, r := range em.records {
		if match(r) {
			keys = append(keys, r.Key)
		}
	}
	em.mu.Unlock()
	for _, k := range keys {
		_ = em.Remove(k)
	}
}

func (em *ExtensionManager) addRecord(dir string, source BrowserExtensionSource, sourceLabel, sourceID string) ExtensionInstallResult {
	m := readExtManifest(dir)
	if m == nil {
		return ExtensionInstallResult{Error: "That folder has no readable manifest.json."}
	}
	if m.Theme != nil || m.App != nil {
		return ExtensionInstallResult{Error: "Themes and apps aren't supported, only extensions."}
	}
	rec := extRecord{
		Key:         shortID(uuid.NewString()),
		Path:        dir,
		Source:      source,
		SourceLabel: sourceLabel,
		SourceID:    sourceID,
		Enabled:     true,
		InstalledAt: time.Now().UnixMilli(),
	}
	em.mu.Lock()
	em.records = append(em.records, rec)
	_ = em.saveIndexLocked()
	em.mu.Unlock()

	em.loadOne(rec)

	em.mu.Lock()
	ext := em.describeLocked(rec)
	em.mu.Unlock()
	return ExtensionInstallResult{OK: true, Extension: &ext}
}

// AddUnpacked registers an unpacked extension folder in place.
func (em *ExtensionManager) AddUnpacked(dir string) ExtensionInstallResult {
	abs, err := filepath.Abs(strings.TrimSpace(dir))
	if err != nil {
		return ExtensionInstallResult{Error: err.Error()}
	}
	em.dropMatching(func(r extRecord) bool {
		return r.Source == ExtSourceUnpacked && r.Path == abs
	})
	return em.addRecord(abs, ExtSourceUnpacked, "Unpacked", "")
}

// InstallFromStore downloads and installs an extension from the Chrome Web Store.
func (em *ExtensionManager) InstallFromStore(input string) ExtensionInstallResult {
	id := ParseStoreExtensionID(input)
	if id == "" {
		return ExtensionInstallResult{Error: "Enter a Chrome Web Store link or 32-character extension ID."}
	}
	crxURL := "https://clients2.google.com/service/update2/crx?response=redirect" +
		"&prodversion=132.0.0.0&acceptformat=crx2,crx3" +
		"&x=" + url.QueryEscape("id="+id+"&installsource=ondemand&uc")
	client := &http.Client{Timeout: 30 * time.Second}
	resp, err := client.Get(crxURL)
	if err != nil {
		return ExtensionInstallResult{Error: fmt.Sprintf("Couldn't download from the Web Store (%v).", err)}
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return ExtensionInstallResult{Error: fmt.Sprintf("Web Store returned HTTP %d.", resp.StatusCode)}
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 64*1024*1024))
	if err != nil {
		return ExtensionInstallResult{Error: fmt.Sprintf("Couldn't read extension download (%v).", err)}
	}
	if len(body) == 0 {
		return ExtensionInstallResult{Error: "The Web Store has no extension with that ID."}
	}
	zipBytes, err := ZipOfCRX(body)
	if err != nil {
		return ExtensionInstallResult{Error: err.Error()}
	}
	if err := os.MkdirAll(em.rootDir, 0o700); err != nil {
		return ExtensionInstallResult{Error: err.Error()}
	}
	dest := filepath.Join(em.rootDir, shortID(uuid.NewString()))
	if err := extractZipSafe(zipBytes, dest); err != nil {
		_ = os.RemoveAll(dest)
		return ExtensionInstallResult{Error: err.Error()}
	}
	em.dropMatching(func(r extRecord) bool { return r.SourceID == id })
	res := em.addRecord(dest, ExtSourceStore, "Web Store", id)
	if !res.OK {
		_ = os.RemoveAll(dest)
	}
	return res
}

// ListExternalExtensions lists installable extensions inside an external browser profile.
func (em *ExtensionManager) ListExternalExtensions(browserID, profileDir string) []ExternalExtension {
	if runtime.GOOS != "darwin" {
		return []ExternalExtension{}
	}
	spec, ok := findBrowserSpec(browserID)
	if !ok {
		return []ExternalExtension{}
	}
	pdir := safeProfilePath(spec, profileDir)
	if pdir == "" {
		return []ExternalExtension{}
	}
	entries, err := os.ReadDir(filepath.Join(pdir, "Extensions"))
	if err != nil {
		return []ExternalExtension{}
	}

	em.mu.Lock()
	installedIDs := map[string]bool{}
	for _, r := range em.records {
		if r.SourceID != "" {
			installedIDs[r.SourceID] = true
		}
	}
	em.mu.Unlock()

	out := []ExternalExtension{}
	for _, e := range entries {
		if !e.IsDir() || !extensionIDRe.MatchString(e.Name()) {
			continue
		}
		dir := newestExtensionVersionDir(filepath.Join(pdir, "Extensions", e.Name()))
		if dir == "" {
			continue
		}
		m := readExtManifest(dir)
		if m == nil || m.Theme != nil || m.App != nil {
			continue
		}
		name := localizeExtText(dir, m, m.Name)
		if name == "" {
			name = e.Name()
		}
		out = append(out, ExternalExtension{
			ID:          e.Name(),
			Name:        name,
			Version:     m.Version,
			Description: localizeExtText(dir, m, m.Description),
			Icon:        readExtIconDataURL(dir, m),
			Installed:   installedIDs[e.Name()],
			Unsupported: unsupportedExtFeatures(m),
		})
	}
	sort.Slice(out, func(i, j int) bool {
		return strings.ToLower(out[i].Name) < strings.ToLower(out[j].Name)
	})
	return out
}

// ImportFromExternal copies an extension out of an external browser profile and loads it.
func (em *ExtensionManager) ImportFromExternal(browserID, profileDir, extID string) ExtensionInstallResult {
	if !extensionIDRe.MatchString(extID) {
		return ExtensionInstallResult{Error: "Invalid extension ID."}
	}
	spec, ok := findBrowserSpec(browserID)
	if !ok {
		return ExtensionInstallResult{Error: "Unknown external browser."}
	}
	pdir := safeProfilePath(spec, profileDir)
	if pdir == "" {
		return ExtensionInstallResult{Error: "Invalid browser profile."}
	}
	srcDir := newestExtensionVersionDir(filepath.Join(pdir, "Extensions", extID))
	if srcDir == "" {
		return ExtensionInstallResult{Error: fmt.Sprintf("That extension isn't in the %s profile anymore.", spec.Name)}
	}
	if err := os.MkdirAll(em.rootDir, 0o700); err != nil {
		return ExtensionInstallResult{Error: err.Error()}
	}
	dest := filepath.Join(em.rootDir, shortID(uuid.NewString()))
	if err := copyExtensionDir(srcDir, dest); err != nil {
		_ = os.RemoveAll(dest)
		if isPrivacyDenial(err) {
			return ExtensionInstallResult{Error: blockedFDAMessage}
		}
		return ExtensionInstallResult{Error: err.Error()}
	}
	em.dropMatching(func(r extRecord) bool { return r.SourceID == extID })
	res := em.addRecord(dest, ExtSourceBrowser, "From "+spec.Name, extID)
	if !res.OK {
		_ = os.RemoveAll(dest)
	}
	return res
}

// SetEnabled toggles an installed extension on or off.
func (em *ExtensionManager) SetEnabled(key string, enabled bool) (*BrowserExtension, error) {
	em.mu.Lock()
	idx := -1
	for i := range em.records {
		if em.records[i].Key == key {
			idx = i
			break
		}
	}
	if idx < 0 {
		em.mu.Unlock()
		return nil, fmt.Errorf("Extension not found.")
	}
	em.records[idx].Enabled = enabled
	rec := em.records[idx]
	_ = em.saveIndexLocked()
	em.mu.Unlock()

	if enabled {
		em.loadOne(rec)
	} else {
		em.rt.Unload(rec.Key)
		em.mu.Lock()
		delete(em.loaded, rec.Key)
		delete(em.errors, rec.Key)
		em.mu.Unlock()
	}

	em.mu.Lock()
	defer em.mu.Unlock()
	for _, r := range em.records {
		if r.Key == key {
			ext := em.describeLocked(r)
			return &ext, nil
		}
	}
	return nil, nil
}

// Reload restarts an enabled extension (useful when editing an unpacked extension).
func (em *ExtensionManager) Reload(key string) (*BrowserExtension, error) {
	em.mu.Lock()
	var found *extRecord
	for i := range em.records {
		if em.records[i].Key == key {
			cp := em.records[i]
			found = &cp
			break
		}
	}
	em.mu.Unlock()
	if found == nil {
		return nil, fmt.Errorf("Extension not found.")
	}
	em.rt.Unload(found.Key)
	em.mu.Lock()
	delete(em.loaded, found.Key)
	delete(em.errors, found.Key)
	em.mu.Unlock()

	if found.Enabled {
		em.loadOne(*found)
	}

	em.mu.Lock()
	defer em.mu.Unlock()
	for _, r := range em.records {
		if r.Key == key {
			ext := em.describeLocked(r)
			return &ext, nil
		}
	}
	return nil, nil
}

// Remove unloads an extension and deletes its copy (leaving unpacked folders untouched).
func (em *ExtensionManager) Remove(key string) error {
	em.mu.Lock()
	idx := -1
	for i := range em.records {
		if em.records[i].Key == key {
			idx = i
			break
		}
	}
	if idx < 0 {
		em.mu.Unlock()
		return nil
	}
	rec := em.records[idx]
	em.records = append(em.records[:idx], em.records[idx+1:]...)
	delete(em.loaded, rec.Key)
	delete(em.errors, rec.Key)
	_ = em.saveIndexLocked()
	em.mu.Unlock()

	em.rt.Unload(rec.Key)
	if rec.Source != ExtSourceUnpacked {
		absRoot, err1 := filepath.Abs(em.rootDir)
		absPath, err2 := filepath.Abs(rec.Path)
		if err1 == nil && err2 == nil && strings.HasPrefix(absPath, absRoot+string(filepath.Separator)) {
			_ = os.RemoveAll(absPath)
		}
	}
	return nil
}

// OpenPage opens a running extension's popup or options page in a floating window.
func (em *ExtensionManager) OpenPage(key, kind string) error {
	em.mu.Lock()
	var ext *BrowserExtension
	for _, r := range em.records {
		if r.Key == key {
			d := em.describeLocked(r)
			ext = &d
			break
		}
	}
	em.mu.Unlock()
	if ext == nil {
		return fmt.Errorf("Extension not found.")
	}
	if !ext.Loaded {
		return fmt.Errorf("%s isn't running.", ext.Name)
	}
	pageURL := ext.PopupURL
	title := ext.Name
	if kind == "options" {
		pageURL = ext.OptionsURL
		title = ext.Name + " — Options"
	}
	if pageURL == "" {
		return fmt.Errorf("%s doesn't have a %s page.", ext.Name, kind)
	}
	return em.rt.OpenPage(key, pageURL, title, 5*time.Second)
}

// Keep sha256 referenced for deterministic ID helpers if needed later.
var _ = sha256.Sum256
