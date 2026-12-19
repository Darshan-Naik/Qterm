package browser

import (
	"bytes"
	"crypto/aes"
	"crypto/cipher"
	"crypto/hmac"
	"crypto/sha1"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"syscall"
	"time"
	"unicode/utf8"

	"qterm/internal/browser/webkit"
)

// External browser discovery and import (macOS Chromium-family browsers).
// Reads cookies, history, and extensions from copies so running browsers are
// never locked or modified.

type externalBrowserSpec struct {
	ID             string
	Name           string
	RelDir         string
	KeychainSvc    string
	KeychainAcct   string
}

var externalBrowsers = []externalBrowserSpec{
	{
		ID:           "chrome",
		Name:         "Google Chrome",
		RelDir:       filepath.Join("Library", "Application Support", "Google", "Chrome"),
		KeychainSvc:  "Chrome Safe Storage",
		KeychainAcct: "Chrome",
	},
	{
		ID:           "arc",
		Name:         "Arc",
		RelDir:       filepath.Join("Library", "Application Support", "Arc", "User Data"),
		KeychainSvc:  "Arc Safe Storage",
		KeychainAcct: "Arc",
	},
	{
		ID:           "brave",
		Name:         "Brave",
		RelDir:       filepath.Join("Library", "Application Support", "BraveSoftware", "Brave-Browser"),
		KeychainSvc:  "Brave Safe Storage",
		KeychainAcct: "Brave",
	},
	{
		ID:           "edge",
		Name:         "Microsoft Edge",
		RelDir:       filepath.Join("Library", "Application Support", "Microsoft Edge"),
		KeychainSvc:  "Microsoft Edge Safe Storage",
		KeychainAcct: "Microsoft Edge",
	},
	{
		ID:           "chromium",
		Name:         "Chromium",
		RelDir:       filepath.Join("Library", "Application Support", "Chromium"),
		KeychainSvc:  "Chromium Safe Storage",
		KeychainAcct: "Chromium",
	},
}

// ExternalProfile describes one profile found in an installed desktop browser.
type ExternalProfile struct {
	BrowserID      string `json:"browserId"`
	BrowserName    string `json:"browserName"`
	Dir            string `json:"dir"`
	Name           string `json:"name"`
	Email          string `json:"email,omitempty"`
	HasCookies     bool   `json:"hasCookies"`
	HasHistory     bool   `json:"hasHistory"`
	HasPasswords   bool   `json:"hasPasswords"`
	ExtensionCount int    `json:"extensionCount"`
}

// ExternalBrowserProfiles is returned by browser profile discovery.
type ExternalBrowserProfiles struct {
	Profiles []ExternalProfile `json:"profiles"`
	Blocked  bool              `json:"blocked"`
}

// CookieImportResult summarizes a cookie/sign-in import from an external browser.
type CookieImportResult struct {
	OK            bool   `json:"ok"`
	Imported      int    `json:"imported,omitempty"`
	Skipped       int    `json:"skipped,omitempty"`
	Undecryptable int    `json:"undecryptable,omitempty"`
	GoogleSkipped int    `json:"googleSkipped,omitempty"`
	Error         string `json:"error,omitempty"`
}

// HistoryImportResult summarizes a browsing history import.
type HistoryImportResult struct {
	OK       bool   `json:"ok"`
	Imported int    `json:"imported,omitempty"`
	Error    string `json:"error,omitempty"`
}

// ExternalExtension is one extension discovered inside an external browser profile.
type ExternalExtension struct {
	ID          string   `json:"id"`
	Name        string   `json:"name"`
	Version     string   `json:"version"`
	Description string   `json:"description,omitempty"`
	Icon        string   `json:"icon,omitempty"`
	Installed   bool     `json:"installed"`
	Unsupported []string `json:"unsupported,omitempty"`
}

var (
	safeProfileDirRe = regexp.MustCompile(`^[\w .-]+$`)
	extensionIDRe    = regexp.MustCompile(`^[a-p]{32}$`)
)

const (
	chromeEpochOffsetS = 11_644_473_600.0
	hostHashBytes      = 32
	blockedFDAMessage  = "macOS is blocking access to browser data. Enable Full Disk Access for Qterm in System Settings > Privacy & Security, then quit and reopen the app."
)

func findBrowserSpec(browserID string) (externalBrowserSpec, bool) {
	for _, spec := range externalBrowsers {
		if spec.ID == browserID {
			return spec, true
		}
	}
	return externalBrowserSpec{}, false
}

func browserBaseDir(spec externalBrowserSpec) string {
	home, err := os.UserHomeDir()
	if err != nil || home == "" {
		return ""
	}
	return filepath.Join(home, spec.RelDir)
}

func safeProfilePath(spec externalBrowserSpec, profileDir string) string {
	if !safeProfileDirRe.MatchString(profileDir) || strings.Contains(profileDir, "..") {
		return ""
	}
	base := browserBaseDir(spec)
	if base == "" {
		return ""
	}
	return filepath.Join(base, profileDir)
}

func isPrivacyDenial(err error) bool {
	if err == nil {
		return false
	}
	return errors.Is(err, os.ErrPermission) || errors.Is(err, syscall.EPERM) || errors.Is(err, syscall.EACCES)
}

func cookieFileIn(profilePath string) string {
	if profilePath == "" {
		return ""
	}
	for _, rel := range []string{"Cookies", filepath.Join("Network", "Cookies")} {
		p := filepath.Join(profilePath, rel)
		if info, err := os.Stat(p); err == nil && !info.IsDir() {
			return p
		}
	}
	return ""
}

func historyFileIn(profilePath string) string {
	if profilePath == "" {
		return ""
	}
	p := filepath.Join(profilePath, "History")
	if info, err := os.Stat(p); err == nil && !info.IsDir() {
		return p
	}
	return ""
}

// ListExternalBrowserProfiles scans macOS Chromium browsers for importable profiles.
func ListExternalBrowserProfiles() ExternalBrowserProfiles {
	if runtime.GOOS != "darwin" {
		return ExternalBrowserProfiles{Profiles: []ExternalProfile{}}
	}
	out := ExternalBrowserProfiles{Profiles: []ExternalProfile{}}
	for _, spec := range externalBrowsers {
		base := browserBaseDir(spec)
		if base == "" {
			continue
		}
		raw, err := os.ReadFile(filepath.Join(base, "Local State"))
		if err != nil {
			if isPrivacyDenial(err) {
				out.Blocked = true
			}
			continue
		}
		var state struct {
			Profile struct {
				InfoCache map[string]struct {
					Name     string `json:"name"`
					UserName string `json:"user_name"`
				} `json:"info_cache"`
			} `json:"profile"`
		}
		if json.Unmarshal(raw, &state) != nil {
			continue
		}
		for dir, info := range state.Profile.InfoCache {
			pdir := safeProfilePath(spec, dir)
			if pdir == "" {
				continue
			}
			hasCookies := cookieFileIn(pdir) != ""
			hasHistory := historyFileIn(pdir) != ""
			hasPasswords := loginDataIn(pdir)
			extCount := countExternalExtensionsIn(pdir)
			if !hasCookies && !hasHistory && !hasPasswords && extCount == 0 {
				continue
			}
			name := strings.TrimSpace(info.Name)
			if name == "" {
				name = dir
			}
			out.Profiles = append(out.Profiles, ExternalProfile{
				BrowserID:      spec.ID,
				BrowserName:    spec.Name,
				Dir:            dir,
				Name:           name,
				Email:          strings.TrimSpace(info.UserName),
				HasCookies:     hasCookies,
				HasHistory:     hasHistory,
				HasPasswords:   hasPasswords,
				ExtensionCount: extCount,
			})
		}
	}
	sort.Slice(out.Profiles, func(i, j int) bool {
		if out.Profiles[i].BrowserName != out.Profiles[j].BrowserName {
			return out.Profiles[i].BrowserName < out.Profiles[j].BrowserName
		}
		return out.Profiles[i].Name < out.Profiles[j].Name
	})
	return out
}

func countExternalExtensionsIn(profilePath string) int {
	entries, err := os.ReadDir(filepath.Join(profilePath, "Extensions"))
	if err != nil {
		return 0
	}
	count := 0
	for _, e := range entries {
		if !e.IsDir() || !extensionIDRe.MatchString(e.Name()) {
			continue
		}
		if newestExtensionVersionDir(filepath.Join(profilePath, "Extensions", e.Name())) != "" {
			count++
		}
	}
	return count
}

func newestExtensionVersionDir(extBase string) string {
	entries, err := os.ReadDir(extBase)
	if err != nil {
		return ""
	}
	var versions []string
	for _, e := range entries {
		if !e.IsDir() {
			continue
		}
		if _, err := os.Stat(filepath.Join(extBase, e.Name(), "manifest.json")); err == nil {
			versions = append(versions, e.Name())
		}
	}
	if len(versions) == 0 {
		return ""
	}
	sort.Slice(versions, func(i, j int) bool {
		return compareVersionStrings(versions[i], versions[j]) < 0
	})
	return filepath.Join(extBase, versions[len(versions)-1])
}

func compareVersionStrings(a, b string) int {
	pa := strings.FieldsFunc(a, func(r rune) bool { return r == '.' || r == '_' })
	pb := strings.FieldsFunc(b, func(r rune) bool { return r == '.' || r == '_' })
	n := len(pa)
	if len(pb) > n {
		n = len(pb)
	}
	for i := 0; i < n; i++ {
		var va, vb int
		if i < len(pa) {
			va, _ = strconv.Atoi(pa[i])
		}
		if i < len(pb) {
			vb, _ = strconv.Atoi(pb[i])
		}
		if va != vb {
			if va < vb {
				return -1
			}
			return 1
		}
	}
	return 0
}

func copyFile(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.Create(dst)
	if err != nil {
		return err
	}
	defer out.Close()
	_, err = io.Copy(out, in)
	return err
}

func copySQLiteWithWAL(src, dst string) error {
	if err := copyFile(src, dst); err != nil {
		return err
	}
	for _, suffix := range []string{"-wal", "-shm"} {
		if _, err := os.Stat(src + suffix); err == nil {
			_ = copyFile(src+suffix, dst+suffix)
		}
	}
	return nil
}

func querySQLiteJSON(dbPath, sqlQuery string) ([]byte, error) {
	cmd := exec.Command("/usr/bin/sqlite3", "-readonly", "-json", dbPath, sqlQuery)
	out, err := cmd.Output()
	if err != nil {
		return nil, fmt.Errorf("Couldn't read browser database: %w", err)
	}
	trimmed := bytes.TrimSpace(out)
	if len(trimmed) == 0 {
		return []byte("[]"), nil
	}
	return trimmed, nil
}

// pbkdf2SHA1 derives a key using PBKDF2-HMAC-SHA1 (RFC 2898) with Go's stdlib.
func pbkdf2SHA1(password, salt []byte, iter, keyLen int) []byte {
	hashLen := sha1.Size
	numBlocks := (keyLen + hashLen - 1) / hashLen
	var dk []byte
	for block := 1; block <= numBlocks; block++ {
		mac := hmac.New(sha1.New, password)
		mac.Write(salt)
		mac.Write([]byte{byte(block >> 24), byte(block >> 16), byte(block >> 8), byte(block)})
		u := mac.Sum(nil)
		t := append([]byte(nil), u...)
		for i := 1; i < iter; i++ {
			mac = hmac.New(sha1.New, password)
			mac.Write(u)
			u = mac.Sum(nil)
			for j := range t {
				t[j] ^= u[j]
			}
		}
		dk = append(dk, t...)
	}
	return dk[:keyLen]
}

func readBrowserKeychainKey(spec externalBrowserSpec) ([]byte, error) {
	cmd := exec.Command("/usr/bin/security", "find-generic-password", "-w", "-s", spec.KeychainSvc, "-a", spec.KeychainAcct)
	out, err := cmd.Output()
	if err != nil {
		return nil, fmt.Errorf("macOS didn't release %s's cookie key. Choose Allow when prompted and try again.", spec.Name)
	}
	secret := strings.TrimSpace(string(out))
	if secret == "" {
		return nil, fmt.Errorf("%s's cookie key is empty.", spec.Name)
	}
	return pbkdf2SHA1([]byte(secret), []byte("saltysalt"), 1003, 16), nil
}

func decryptChromeCookieValue(encrypted []byte, plainValue, hostKey string, key []byte) (string, bool) {
	if len(encrypted) == 0 {
		return plainValue, true
	}
	if len(encrypted) < 3 || string(encrypted[:3]) != "v10" {
		return "", false
	}
	ciphertext := encrypted[3:]
	if len(ciphertext) == 0 || len(ciphertext)%aes.BlockSize != 0 {
		return "", false
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return "", false
	}
	iv := bytes.Repeat([]byte{0x20}, aes.BlockSize)
	plain := make([]byte, len(ciphertext))
	cipher.NewCBCDecrypter(block, iv).CryptBlocks(plain, ciphertext)

	pad := int(plain[len(plain)-1])
	if pad <= 0 || pad > aes.BlockSize || pad > len(plain) {
		return "", false
	}
	for i := len(plain) - pad; i < len(plain); i++ {
		if int(plain[i]) != pad {
			return "", false
		}
	}
	plain = plain[:len(plain)-pad]

	// Newer Chromium prefixes the decrypted value with SHA-256(host_key).
	hostHash := sha256.Sum256([]byte(hostKey))
	if len(plain) >= hostHashBytes && bytes.Equal(plain[:hostHashBytes], hostHash[:]) {
		plain = plain[hostHashBytes:]
	}
	if !utf8.Valid(plain) {
		return "", false
	}
	value := string(plain)
	for _, r := range value {
		if r < 0x20 || r == utf8.RuneError {
			return "", false
		}
	}
	return value, true
}

func isGoogleHost(host string) bool {
	bare := strings.ToLower(strings.TrimPrefix(host, "."))
	return bare == "google.com" || strings.HasSuffix(bare, ".google.com")
}

func sameSiteString(v int) string {
	switch v {
	case 0:
		return "none"
	case 1:
		return "lax"
	case 2:
		return "strict"
	default:
		return ""
	}
}

// ImportExternalCookies decrypts cookies from an external Chromium profile and
// injects them into WebKit's shared cookie store.
func ImportExternalCookies(browserID, profileDir string) CookieImportResult {
	if runtime.GOOS != "darwin" {
		return CookieImportResult{Error: "Importing browser sign-ins is only available on macOS."}
	}
	spec, ok := findBrowserSpec(browserID)
	if !ok {
		return CookieImportResult{Error: "Unknown external browser."}
	}
	pdir := safeProfilePath(spec, profileDir)
	source := cookieFileIn(pdir)
	if source == "" {
		return CookieImportResult{Error: fmt.Sprintf("That %s profile has no cookies to import.", spec.Name)}
	}

	scratch, err := os.MkdirTemp("", "qterm-cookies-*")
	if err != nil {
		return CookieImportResult{Error: err.Error()}
	}
	defer os.RemoveAll(scratch)

	copyPath := filepath.Join(scratch, "Cookies")
	if err := copySQLiteWithWAL(source, copyPath); err != nil {
		if isPrivacyDenial(err) {
			return CookieImportResult{Error: blockedFDAMessage}
		}
		return CookieImportResult{Error: err.Error()}
	}

	const query = "SELECT host_key, name, value, hex(encrypted_value) AS encrypted_hex, path, " +
		"CAST(expires_utc AS TEXT) AS expires_utc, is_secure, is_httponly, samesite, has_expires FROM cookies"
	rawJSON, err := querySQLiteJSON(copyPath, query)
	if err != nil {
		return CookieImportResult{Error: err.Error()}
	}

	var rows []struct {
		HostKey      string `json:"host_key"`
		Name         string `json:"name"`
		Value        string `json:"value"`
		EncryptedHex string `json:"encrypted_hex"`
		Path         string `json:"path"`
		ExpiresUTC   string `json:"expires_utc"`
		IsSecure     int    `json:"is_secure"`
		IsHTTPOnly   int    `json:"is_httponly"`
		SameSite     int    `json:"samesite"`
		HasExpires   int    `json:"has_expires"`
	}
	if err := json.Unmarshal(rawJSON, &rows); err != nil {
		return CookieImportResult{Error: fmt.Sprintf("Couldn't parse %s cookies.", spec.Name)}
	}

	key, err := readBrowserKeychainKey(spec)
	if err != nil {
		return CookieImportResult{Error: err.Error()}
	}

	nowS := float64(time.Now().Unix())
	var (
		skipped       int
		undecryptable int
		googleSkipped int
		cookies       []webkit.Cookie
	)
	for _, r := range rows {
		if r.HostKey == "" || r.Name == "" {
			skipped++
			continue
		}
		if isGoogleHost(r.HostKey) {
			googleSkipped++
			continue
		}
		enc, _ := hex.DecodeString(r.EncryptedHex)
		val, ok := decryptChromeCookieValue(enc, r.Value, r.HostKey, key)
		if !ok {
			undecryptable++
			continue
		}
		var expiresSec float64
		hasExp := false
		if r.HasExpires == 1 {
			if rawExp, err := strconv.ParseFloat(r.ExpiresUTC, 64); err == nil && rawExp > 0 {
				expiresSec = rawExp/1_000_000.0 - chromeEpochOffsetS
				if expiresSec <= nowS {
					skipped++
					continue
				}
				hasExp = true
			}
		}
		p := r.Path
		if p == "" {
			p = "/"
		}
		cookies = append(cookies, webkit.Cookie{
			Name:       r.Name,
			Value:      val,
			Domain:     r.HostKey,
			Path:       p,
			Secure:     r.IsSecure == 1,
			HTTPOnly:   r.IsHTTPOnly == 1,
			SameSite:   sameSiteString(r.SameSite),
			ExpiresSec: expiresSec,
			HasExpires: hasExp,
		})
	}
	if len(rows) > 0 && len(cookies) == 0 && undecryptable > 0 {
		return CookieImportResult{
			Error: fmt.Sprintf("None of this profile's cookies could be decrypted with this Mac's %s key.", spec.Name),
		}
	}

	res, err := webkit.SetCookies(cookies, 30*time.Second)
	if err != nil {
		return CookieImportResult{Error: err.Error()}
	}
	return CookieImportResult{
		OK:            true,
		Imported:      res.Imported,
		Skipped:       skipped + res.Skipped,
		Undecryptable: undecryptable,
		GoogleSkipped: googleSkipped,
	}
}

// ImportExternalHistory merges recent visits from an external Chromium profile
// into the built-in browser's history for address-bar suggestions.
func ImportExternalHistory(browserID, profileDir string, hist *History) HistoryImportResult {
	if runtime.GOOS != "darwin" {
		return HistoryImportResult{Error: "Importing browser history is only available on macOS."}
	}
	if hist == nil {
		return HistoryImportResult{Error: "Browser history is not ready."}
	}
	spec, ok := findBrowserSpec(browserID)
	if !ok {
		return HistoryImportResult{Error: "Unknown external browser."}
	}
	pdir := safeProfilePath(spec, profileDir)
	source := historyFileIn(pdir)
	if source == "" {
		return HistoryImportResult{Error: fmt.Sprintf("That %s profile has no history to import.", spec.Name)}
	}

	scratch, err := os.MkdirTemp("", "qterm-history-*")
	if err != nil {
		return HistoryImportResult{Error: err.Error()}
	}
	defer os.RemoveAll(scratch)

	copyPath := filepath.Join(scratch, "History")
	if err := copySQLiteWithWAL(source, copyPath); err != nil {
		if isPrivacyDenial(err) {
			return HistoryImportResult{Error: blockedFDAMessage}
		}
		return HistoryImportResult{Error: err.Error()}
	}

	const query = "SELECT url, title FROM urls WHERE url LIKE 'http://%' OR url LIKE 'https://%' " +
		"ORDER BY last_visit_time DESC LIMIT 80"
	rawJSON, err := querySQLiteJSON(copyPath, query)
	if err != nil {
		return HistoryImportResult{Error: err.Error()}
	}

	var rows []struct {
		URL   string `json:"url"`
		Title string `json:"title"`
	}
	if err := json.Unmarshal(rawJSON, &rows); err != nil {
		return HistoryImportResult{Error: fmt.Sprintf("Couldn't parse %s history.", spec.Name)}
	}
	// Record oldest-to-newest so the most recent URLs end up at the top.
	imported := 0
	for i := len(rows) - 1; i >= 0; i-- {
		u := strings.TrimSpace(rows[i].URL)
		if u == "" {
			continue
		}
		hist.RecordVisit(u, strings.TrimSpace(rows[i].Title))
		imported++
	}
	return HistoryImportResult{OK: true, Imported: imported}
}
