// Package account stores the local user profile shown in Settings.
// Share/network identity is intentionally out of scope here.
package account

import (
	"crypto/sha1"
	"encoding/base64"
	"encoding/json"
	"os"
	"os/exec"
	"os/user"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"
)

const (
	// NameMax is the longest display name we keep.
	NameMax = 40
	// PhotoMax is the largest JPEG data URL we accept.
	PhotoMax    = 64_000
	photoPrefix = "data:image/jpeg;base64,"
)

var avatarColors = []string{
	"#5B8DEF", "#7C6CF0", "#D4537E", "#E08C3A", "#3D9A6A",
	"#2AA8A0", "#C45C26", "#6B7C93", "#9B59B6", "#1ABC9C",
}

// Profile is the user's name and optional photo.
type Profile struct {
	ID        string `json:"id,omitempty"`
	Name      string `json:"name"`
	Color     string `json:"color"`
	Photo     string `json:"photo,omitempty"`
	CreatedAt int64  `json:"createdAt"`
}

// Result is a save outcome.
type Result struct {
	OK    bool   `json:"ok"`
	Error string `json:"error,omitempty"`
}

type storeFile struct {
	Name      string `json:"name"`
	Photo     string `json:"photo,omitempty"`
	CreatedAt int64  `json:"createdAt"`
}

// Store reads and writes account.json under the app data dir.
type Store struct {
	mu   sync.Mutex
	path string
}

// NewStore opens (or creates) the account file in dataDir.
func NewStore(dataDir string) *Store {
	return &Store{path: filepath.Join(dataDir, "account.json")}
}

func (s *Store) load() (storeFile, error) {
	data, err := os.ReadFile(s.path)
	if err != nil {
		if os.IsNotExist(err) {
			return storeFile{}, nil
		}
		return storeFile{}, err
	}
	var f storeFile
	if err := json.Unmarshal(data, &f); err != nil {
		return storeFile{}, err
	}
	return f, nil
}

func (s *Store) save(f storeFile) error {
	data, err := json.MarshalIndent(f, "", "  ")
	if err != nil {
		return err
	}
	tmp := s.path + ".tmp"
	if err := os.WriteFile(tmp, data, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, s.path)
}

// Get returns the profile, seeding from the device name on first use.
func (s *Store) Get() (Profile, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	f, err := s.load()
	if err != nil {
		return Profile{}, err
	}
	if strings.TrimSpace(f.Name) == "" {
		name := DeviceName()
		if name == "" {
			return Profile{}, nil
		}
		f = storeFile{Name: CleanName(name), CreatedAt: time.Now().UnixMilli()}
		if err := s.save(f); err != nil {
			return Profile{}, err
		}
	}
	return profileFrom(f), nil
}

// SetName updates the display name.
func (s *Store) SetName(name string) Result {
	cleaned := CleanName(name)
	if cleaned == "" {
		return Result{OK: false, Error: "Enter a name."}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	f, err := s.load()
	if err != nil {
		return Result{OK: false, Error: err.Error()}
	}
	if f.CreatedAt == 0 {
		f.CreatedAt = time.Now().UnixMilli()
	}
	f.Name = cleaned
	if err := s.save(f); err != nil {
		return Result{OK: false, Error: err.Error()}
	}
	return Result{OK: true}
}

// SetPhoto sets or clears the photo. Pass nil to clear; a non-nil empty string keeps the current photo.
func (s *Store) SetPhoto(photo *string) Result {
	s.mu.Lock()
	defer s.mu.Unlock()
	f, err := s.load()
	if err != nil {
		return Result{OK: false, Error: err.Error()}
	}
	if strings.TrimSpace(f.Name) == "" {
		return Result{OK: false, Error: "Set a name first."}
	}
	if photo == nil {
		f.Photo = ""
	} else if *photo != "" {
		cleaned := CleanPhoto(*photo)
		if cleaned == "" {
			return Result{OK: false, Error: "That photo is too large or not a JPEG."}
		}
		f.Photo = cleaned
	}
	if err := s.save(f); err != nil {
		return Result{OK: false, Error: err.Error()}
	}
	return Result{OK: true}
}

// SetPhotoFromFile reads a JPEG into the profile.
func (s *Store) SetPhotoFromFile(path string) Result {
	path = strings.TrimSpace(path)
	if path == "" {
		return Result{OK: false, Error: "No file selected."}
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return Result{OK: false, Error: "Could not read that file."}
	}
	if len(data) < 3 || data[0] != 0xff || data[1] != 0xd8 {
		return Result{OK: false, Error: "Choose a JPEG photo."}
	}
	encoded := photoPrefix + base64.StdEncoding.EncodeToString(data)
	if CleanPhoto(encoded) == "" {
		return Result{OK: false, Error: "That photo is too large or not a JPEG."}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	f, err := s.load()
	if err != nil {
		return Result{OK: false, Error: err.Error()}
	}
	if strings.TrimSpace(f.Name) == "" {
		return Result{OK: false, Error: "Set a name first."}
	}
	f.Photo = encoded
	if err := s.save(f); err != nil {
		return Result{OK: false, Error: err.Error()}
	}
	return Result{OK: true}
}

func profileFrom(f storeFile) Profile {
	id := idFor(f.Name, f.CreatedAt)
	p := Profile{
		ID:        id,
		Name:      f.Name,
		Color:     ColorFor(id),
		CreatedAt: f.CreatedAt,
	}
	if photo := CleanPhoto(f.Photo); photo != "" {
		p.Photo = photo
	}
	return p
}

// CleanName trims and clamps a display name.
func CleanName(name string) string {
	name = strings.Map(func(r rune) rune {
		if r < 32 || r == 127 {
			return ' '
		}
		return r
	}, name)
	name = strings.Join(strings.Fields(name), " ")
	if len(name) > NameMax {
		name = name[:NameMax]
	}
	return name
}

// CleanPhoto keeps a small JPEG data URL only.
func CleanPhoto(photo string) string {
	if !strings.HasPrefix(photo, photoPrefix) || len(photo) > PhotoMax {
		return ""
	}
	body := photo[len(photoPrefix):]
	if _, err := base64.StdEncoding.DecodeString(body); err != nil {
		return ""
	}
	return photo
}

// ColorFor picks a stable avatar color from an id.
func ColorFor(id string) string {
	var hash uint32
	for i := 0; i < len(id); i++ {
		hash = hash*31 + uint32(id[i])
	}
	return avatarColors[int(hash)%len(avatarColors)]
}

func idFor(name string, createdAt int64) string {
	sum := sha1.Sum([]byte(name + "\x00" + itoa(createdAt)))
	return base64.RawURLEncoding.EncodeToString(sum[:12])
}

func itoa(n int64) string {
	if n == 0 {
		return "0"
	}
	neg := n < 0
	if neg {
		n = -n
	}
	var b [20]byte
	i := len(b)
	for n > 0 {
		i--
		b[i] = byte('0' + n%10)
		n /= 10
	}
	if neg {
		i--
		b[i] = '-'
	}
	return string(b[i:])
}

// DeviceName returns the macOS full name or the login name.
func DeviceName() string {
	if runtime.GOOS == "darwin" {
		out, err := exec.Command("/usr/bin/id", "-F").Output()
		if err == nil {
			if name := strings.TrimSpace(string(out)); name != "" {
				return name
			}
		}
	}
	if u, err := user.Current(); err == nil {
		if u.Name != "" && u.Name != u.Username {
			return u.Name
		}
		return u.Username
	}
	return ""
}

// Initials returns up to two letters for an avatar.
func Initials(name string) string {
	words := strings.Fields(strings.TrimSpace(name))
	letters := make([]rune, 0, 2)
	for _, w := range words {
		for _, r := range w {
			if (r >= 'A' && r <= 'Z') || (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') {
				letters = append(letters, r)
				break
			}
		}
		if len(letters) == 2 {
			break
		}
	}
	if len(letters) == 0 {
		return "?"
	}
	return strings.ToUpper(string(letters))
}
