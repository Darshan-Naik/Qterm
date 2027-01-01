package webdoor

import (
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"os"
	"slices"
	"sync"
	"time"

	"github.com/google/uuid"

	"qterm/internal/fsx"
)

const (
	// unusedFor is how long a device stays let in without coming back.
	unusedFor  = 30 * 24 * time.Hour
	maxDevices = 32
)

// Device is one the user let in.
type Device struct {
	ID string `json:"id"`
	// Name is what it called itself: "iPhone, Safari".
	Name string `json:"name"`
	// Hash is of its token, which only the device has.
	Hash string `json:"hash"`
	// AddedAt and SeenAt are in ms.
	AddedAt int64 `json:"addedAt"`
	SeenAt  int64 `json:"seenAt"`
}

// Devices are those let in, kept in a file of their own that only the user can
// read. It never goes to a page.
type Devices struct {
	path string
	now  func() time.Time // time.Now, but in tests

	mu  sync.Mutex
	all []Device
}

// ReadDevices reads them. A file that can't be read lets nobody in.
func ReadDevices(path string) *Devices {
	d := &Devices{path: path, now: time.Now}
	if raw, err := os.ReadFile(path); err == nil {
		_ = json.Unmarshal(raw, &d.all)
	}
	return d
}

// List is those let in, the latest first, without what would tell of their tokens.
func (d *Devices) List() []Device {
	d.mu.Lock()
	defer d.mu.Unlock()
	d.dropOldLocked()
	out := slices.Clone(d.all)
	for i := range out {
		out[i].Hash = ""
	}
	slices.Reverse(out)
	return out
}

// Remove takes one off. An error is that it couldn't be saved: it is off until
// the app starts again.
func (d *Devices) Remove(id string) error {
	d.mu.Lock()
	defer d.mu.Unlock()
	d.all = slices.DeleteFunc(d.all, func(o Device) bool { return o.ID == id })
	return d.saveLocked()
}

// add lets one in and gives its token. One that got in before, and says with
// what, stays the same device: a page it still has open goes when it is removed.
func (d *Devices) add(name, had string) (string, error) {
	token := secret()
	d.mu.Lock()
	defer d.mu.Unlock()
	now, id := d.now().UnixMilli(), uuid.NewString()
	before := slices.Clone(d.all)
	if at := d.atLocked(sha256.Sum256([]byte(had))); at >= 0 {
		id = d.all[at].ID
		d.all = slices.Delete(d.all, at, at+1)
	}
	if len(d.all) >= maxDevices {
		return "", errors.New("too many devices")
	}
	sum := sha256.Sum256([]byte(token))
	d.all = append(d.all, Device{ID: id, Name: name, Hash: hex.EncodeToString(sum[:]), AddedAt: now, SeenAt: now})
	if err := d.saveLocked(); err != nil {
		d.all = before
		return "", err
	}
	return token, nil
}

// find is the device a token was given to, by the token's hash.
func (d *Devices) find(sum [32]byte) (id string, ok bool) {
	d.mu.Lock()
	defer d.mu.Unlock()
	at := d.atLocked(sum)
	if at < 0 {
		return "", false
	}
	return d.all[at].ID, true
}

func (d *Devices) atLocked(sum [32]byte) int {
	d.dropOldLocked()
	want, found := []byte(hex.EncodeToString(sum[:])), -1
	for i, o := range d.all {
		if subtle.ConstantTimeCompare([]byte(o.Hash), want) == 1 {
			found = i
		}
	}
	return found
}

// seen notes that a device is here now. It is only saved when it comes and goes.
func (d *Devices) seen(id string, save bool) {
	d.mu.Lock()
	defer d.mu.Unlock()
	for i := range d.all {
		if d.all[i].ID == id {
			d.all[i].SeenAt = d.now().UnixMilli()
			if save {
				_ = d.saveLocked()
			}
		}
	}
}

func (d *Devices) dropOldLocked() {
	since := d.now().Add(-unusedFor).UnixMilli()
	d.all = slices.DeleteFunc(d.all, func(o Device) bool { return o.SeenAt < since })
}

func (d *Devices) saveLocked() error {
	raw, err := json.MarshalIndent(d.all, "", "  ")
	if err != nil {
		return err
	}
	return fsx.WriteFileAtomic(d.path, raw, 0o600)
}
