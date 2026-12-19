package browser

import (
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
)

// PasswordImportResult is what importing another browser's passwords did.
type PasswordImportResult struct {
	OK            bool   `json:"ok"`
	Imported      int    `json:"imported,omitempty"`
	Undecryptable int    `json:"undecryptable,omitempty"`
	Error         string `json:"error,omitempty"`
}

var loginDataFiles = []string{"Login Data", "Login Data For Account"}

// loginDataIn reports whether a profile has a saved-passwords database.
func loginDataIn(profilePath string) bool {
	for _, name := range loginDataFiles {
		if _, err := os.Stat(filepath.Join(profilePath, name)); err == nil {
			return true
		}
	}
	return false
}

// ImportExternalPasswords reads saved passwords from a Chromium profile's
// "Login Data" databases (copies, so the browser is never locked) and keeps
// them. Sign-ins with no password (passkeys, federated logins) are skipped.
func ImportExternalPasswords(browserID, profileDir string, p *Passwords) PasswordImportResult {
	if runtime.GOOS != "darwin" {
		return PasswordImportResult{Error: "Importing passwords is only available on macOS."}
	}
	if p == nil {
		return PasswordImportResult{Error: "The browser isn't ready yet."}
	}
	spec, ok := findBrowserSpec(browserID)
	if !ok {
		return PasswordImportResult{Error: "Unknown external browser."}
	}
	pdir := safeProfilePath(spec, profileDir)

	scratch, err := os.MkdirTemp("", "qterm-logins-*")
	if err != nil {
		return PasswordImportResult{Error: err.Error()}
	}
	defer os.RemoveAll(scratch)

	type row struct {
		Origin      string `json:"origin_url"`
		Username    string `json:"username_value"`
		PasswordHex string `json:"password_hex"`
	}
	const query = "SELECT origin_url, username_value, hex(password_value) AS password_hex " +
		"FROM logins WHERE blacklisted_by_user = 0"
	var rows []row
	found := false
	for i, name := range loginDataFiles {
		src := filepath.Join(pdir, name)
		if _, err := os.Stat(src); err != nil {
			if isPrivacyDenial(err) {
				return PasswordImportResult{Error: blockedFDAMessage}
			}
			continue
		}
		found = true
		dst := filepath.Join(scratch, fmt.Sprintf("logins-%d", i))
		if err := copySQLiteWithWAL(src, dst); err != nil {
			if isPrivacyDenial(err) {
				return PasswordImportResult{Error: blockedFDAMessage}
			}
			return PasswordImportResult{Error: err.Error()}
		}
		raw, err := querySQLiteJSON(dst, query)
		if err != nil {
			continue
		}
		var part []row
		if json.Unmarshal(raw, &part) == nil {
			rows = append(rows, part...)
		}
	}
	if !found {
		return PasswordImportResult{Error: fmt.Sprintf("That %s profile has no saved passwords.", spec.Name)}
	}
	if len(rows) == 0 {
		return PasswordImportResult{OK: true}
	}

	key, err := readBrowserKeychainKey(spec)
	if err != nil {
		return PasswordImportResult{Error: err.Error()}
	}
	logins, undecryptable := decryptLogins(rows, func(enc []byte) (string, bool) {
		return decryptChromeCookieValue(enc, "", "", key)
	}, func(r row) (string, string, string) { return r.Origin, r.Username, r.PasswordHex })
	if len(logins) == 0 && undecryptable > 0 {
		return PasswordImportResult{Error: fmt.Sprintf("None of this profile's passwords could be decrypted with this Mac's %s key.", spec.Name)}
	}
	n, err := p.Import(logins)
	if err != nil {
		return PasswordImportResult{Error: err.Error()}
	}
	return PasswordImportResult{OK: true, Imported: n, Undecryptable: undecryptable}
}

// decryptLogins turns rows into logins, skipping ones with no password and
// counting ones that couldn't be decrypted.
func decryptLogins[R any](rows []R, decrypt func([]byte) (string, bool), fields func(R) (origin, user, pwHex string)) ([]Login, int) {
	var out []Login
	bad := 0
	seen := map[string]bool{}
	for _, r := range rows {
		origin, user, pwHex := fields(r)
		enc, err := hex.DecodeString(pwHex)
		if err != nil || len(enc) == 0 || PageOrigin(origin) == "" {
			continue
		}
		pw, ok := decrypt(enc)
		if !ok {
			bad++
			continue
		}
		if pw == "" {
			continue
		}
		k := PageOrigin(origin) + "\x00" + user
		if seen[k] {
			continue
		}
		seen[k] = true
		out = append(out, Login{URL: origin, Username: user, Password: pw})
	}
	return out, bad
}
