// Package account stores the local user profile shown in Settings.
// Share/network identity is intentionally out of scope here.
package account

import (
	"bytes"
	"crypto/sha1"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"image"
	"image/jpeg"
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

const macPhotoPX = 192

// ReadMacUserPhoto reads the macOS login user's JPEGPhoto via dscl and returns
// a data:image/jpeg;base64,... URL sized to fit PhotoMax.
func ReadMacUserPhoto() (string, error) {
	if runtime.GOOS != "darwin" {
		return "", errors.New("Mac user photo is only available on macOS.")
	}
	u, err := user.Current()
	if err != nil || strings.TrimSpace(u.Username) == "" {
		return "", errors.New("Could not determine the current macOS user.")
	}
	record := "/Users/" + u.Username
	out, err := exec.Command("/usr/bin/dscl", ".", "-read", record, "JPEGPhoto").Output()
	if err != nil {
		return "", errors.New("No Mac user photo found.")
	}
	raw, err := parseDSCLJPEGPhoto(out)
	if err != nil {
		return "", err
	}
	return encodeAvatarJPEG(raw)
}

// HasMacUserPhoto reports whether a readable macOS login JPEGPhoto exists for the current user.
func HasMacUserPhoto() bool {
	photo, err := ReadMacUserPhoto()
	return err == nil && photo != ""
}

// parseDSCLJPEGPhoto extracts JPEG bytes from `dscl . -read /Users/<user> JPEGPhoto` output,
// accepting either hex-encoded text or raw JPEG binary after the JPEGPhoto: header.
func parseDSCLJPEGPhoto(out []byte) ([]byte, error) {
	trimmed := bytes.TrimSpace(out)
	if len(trimmed) == 0 {
		return nil, errors.New("No Mac user photo found.")
	}
	if bytes.HasPrefix(trimmed, []byte("JPEGPhoto:")) {
		trimmed = bytes.TrimSpace(trimmed[len("JPEGPhoto:"):])
	}
	if len(trimmed) >= 2 && trimmed[0] == 0xff && trimmed[1] == 0xd8 {
		return trimmed, nil
	}
	var hexBuf strings.Builder
	hexBuf.Grow(len(trimmed))
	for _, b := range trimmed {
		if b == ' ' || b == '\t' || b == '\n' || b == '\r' {
			continue
		}
		hexBuf.WriteByte(b)
	}
	hexStr := hexBuf.String()
	if len(hexStr) < 4 || len(hexStr)%2 != 0 {
		return nil, errors.New("No Mac user photo found.")
	}
	raw, err := hex.DecodeString(hexStr)
	if err != nil || len(raw) < 2 || raw[0] != 0xff || raw[1] != 0xd8 {
		return nil, errors.New("Mac user photo is not a valid JPEG.")
	}
	return raw, nil
}

// encodeAvatarJPEG returns a JPEG data URL within PhotoMax, cropping and shrinking
// large photos to a square 192x192 avatar when needed.
func encodeAvatarJPEG(raw []byte) (string, error) {
	if len(raw) < 2 || raw[0] != 0xff || raw[1] != 0xd8 {
		return "", errors.New("Mac user photo is not a valid JPEG.")
	}
	direct := photoPrefix + base64.StdEncoding.EncodeToString(raw)
	if CleanPhoto(direct) != "" {
		if img, err := jpeg.Decode(bytes.NewReader(raw)); err == nil {
			b := img.Bounds()
			if b.Dx() <= macPhotoPX*2 && b.Dy() <= macPhotoPX*2 {
				return direct, nil
			}
			if shrunk, err := shrinkSquareJPEG(img); err == nil {
				return shrunk, nil
			}
		}
		return direct, nil
	}
	img, err := jpeg.Decode(bytes.NewReader(raw))
	if err != nil {
		return "", errors.New("That photo is too large or not a readable JPEG.")
	}
	return shrinkSquareJPEG(img)
}

func shrinkSquareJPEG(src image.Image) (string, error) {
	b := src.Bounds()
	w, h := b.Dx(), b.Dy()
	side := w
	if h < side {
		side = h
	}
	if side <= 0 {
		return "", errors.New("Photo is empty.")
	}
	ox := b.Min.X + (w-side)/2
	oy := b.Min.Y + (h-side)/2
	dstSize := macPhotoPX
	if side < dstSize {
		dstSize = side
	}
	dst := image.NewRGBA(image.Rect(0, 0, dstSize, dstSize))
	for y := 0; y < dstSize; y++ {
		sy := oy + (y*side)/dstSize
		for x := 0; x < dstSize; x++ {
			sx := ox + (x*side)/dstSize
			dst.Set(x, y, src.At(sx, sy))
		}
	}
	for _, q := range []int{82, 70, 55} {
		var buf bytes.Buffer
		if err := jpeg.Encode(&buf, dst, &jpeg.Options{Quality: q}); err != nil {
			return "", err
		}
		encoded := photoPrefix + base64.StdEncoding.EncodeToString(buf.Bytes())
		if CleanPhoto(encoded) != "" {
			return encoded, nil
		}
	}
	return "", errors.New("That photo is too large.")
}
