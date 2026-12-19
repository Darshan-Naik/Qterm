package browser

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

// Sign-ins the built-in browser keeps and fills back in.
//
// The page side (PasswordScript) runs in a world of its own: it notices a
// sign-in being made and offers saved ones in a login form. This side keeps
// them, each password sealed with a key from the system keychain before it
// touches disk; where the keychain can't be used nothing is kept.
//
// A password only ever goes to the page it was saved on: the site comes from
// WebKit's record of the frame that asked, never from anything the page says,
// and only a tab's top-level page is answered. The app's UI learns which
// accounts exist, not their passwords.

const (
	candidateKept   = 60 * time.Second
	offerKept       = 5 * time.Minute
	maxUsernameLen  = 300
	maxPasswordLen  = 1000
	passwordsFile   = "browser-passwords.json"
	passwordOfferID = 10
)

// Answers to an offer to save a sign-in.
const (
	PasswordSave    = "save"
	PasswordNever   = "never"
	PasswordDismiss = "dismiss"
)

// ErrPasswordsUnavailable means the keychain can't be used, so nothing is kept.
var ErrPasswordsUnavailable = errors.New("the system keychain isn't available, so passwords can't be kept")

// Sealer encrypts passwords at rest.
type Sealer interface {
	Seal(plain string) (string, error)
	Open(sealed string) (string, error)
}

// PasswordOffer asks the user whether to keep a sign-in just made.
type PasswordOffer struct {
	ID       string `json:"id"`
	TabID    string `json:"tabId"`
	Origin   string `json:"origin"`
	Username string `json:"username"`
	Update   bool   `json:"update"`
}

// PasswordAccount is one saved sign-in, without its password.
type PasswordAccount struct {
	ID        string `json:"id"`
	Origin    string `json:"origin"`
	Username  string `json:"username"`
	UpdatedAt int64  `json:"updatedAt"`
}

// PasswordList is what Settings shows.
type PasswordList struct {
	Available   bool              `json:"available"`
	OfferToSave bool              `json:"offerToSave"`
	Accounts    []PasswordAccount `json:"accounts"`
	NeverSites  []string          `json:"neverSites"`
}

// Login is a sign-in read out of another browser.
type Login struct {
	URL      string
	Username string
	Password string
}

type passwordEntry struct {
	ID         string `json:"id"`
	Origin     string `json:"origin"`
	Username   string `json:"username"`
	Secret     string `json:"secret"`
	CreatedAt  int64  `json:"createdAt"`
	UpdatedAt  int64  `json:"updatedAt"`
	LastUsedAt int64  `json:"lastUsedAt"`
}

type passwordStore struct {
	OfferToSave bool            `json:"offerToSave"`
	Never       []string        `json:"never"`
	Entries     []passwordEntry `json:"entries"`
}

type signIn struct {
	origin   string
	username string
	password string
	at       time.Time
}

// Passwords keeps saved sign-ins and talks to the page side.
type Passwords struct {
	path   string
	sealer func() (Sealer, error)

	// Reply runs JavaScript in a tab's password world; Offer asks the user.
	Reply func(tabID, js string)
	Offer func(PasswordOffer)

	mu         sync.Mutex
	store      *passwordStore
	candidates map[string]signIn
	usernames  map[string]signIn
	offers     map[string]signIn
	now        func() time.Time
}

// NewPasswords keeps sign-ins in dataDir, sealed by what sealer returns.
func NewPasswords(dataDir string, sealer func() (Sealer, error)) *Passwords {
	return &Passwords{
		path:       filepath.Join(dataDir, passwordsFile),
		sealer:     sealer,
		candidates: map[string]signIn{},
		usernames:  map[string]signIn{},
		offers:     map[string]signIn{},
		now:        time.Now,
	}
}

func newPasswordID(n int) string {
	b := make([]byte, (n+1)/2)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)[:n]
}

// PageOrigin is a URL's origin when it's a web page that can sign in.
func PageOrigin(raw string) string {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		return ""
	}
	return strings.ToLower(u.Scheme + "://" + u.Host)
}

func (p *Passwords) loadLocked() *passwordStore {
	if p.store != nil {
		return p.store
	}
	p.store = &passwordStore{OfferToSave: true}
	b, err := os.ReadFile(p.path)
	if err != nil {
		return p.store
	}
	var raw struct {
		OfferToSave *bool           `json:"offerToSave"`
		Never       []string        `json:"never"`
		Entries     []passwordEntry `json:"entries"`
	}
	if json.Unmarshal(b, &raw) != nil {
		return p.store
	}
	p.store.OfferToSave = raw.OfferToSave == nil || *raw.OfferToSave
	p.store.Never = raw.Never
	for _, e := range raw.Entries {
		if e.ID != "" && e.Origin != "" && e.Secret != "" {
			p.store.Entries = append(p.store.Entries, e)
		}
	}
	return p.store
}

// saveLocked writes through a temp file; the passwords in it are sealed, the
// sites and usernames are not, so it's readable by the user only.
func (p *Passwords) saveLocked() {
	b, err := json.MarshalIndent(p.loadLocked(), "", "  ")
	if err != nil {
		return
	}
	_ = os.MkdirAll(filepath.Dir(p.path), 0o700)
	tmp := p.path + ".tmp"
	if os.WriteFile(tmp, b, 0o600) == nil {
		_ = os.Rename(tmp, p.path)
	}
}

func (p *Passwords) sealerOrNil() Sealer {
	if p.sealer == nil {
		return nil
	}
	s, err := p.sealer()
	if err != nil {
		return nil
	}
	return s
}

func (p *Passwords) open(s Sealer, e passwordEntry) (string, bool) {
	if s == nil {
		return "", false
	}
	v, err := s.Open(e.Secret)
	return v, err == nil
}

func (p *Passwords) upsertLocked(s Sealer, origin, username, password string) error {
	sealed, err := s.Seal(password)
	if err != nil {
		return err
	}
	st := p.loadLocked()
	now := p.now().UnixMilli()
	for i := range st.Entries {
		if st.Entries[i].Origin == origin && st.Entries[i].Username == username {
			st.Entries[i].Secret = sealed
			st.Entries[i].UpdatedAt = now
			return nil
		}
	}
	st.Entries = append(st.Entries, passwordEntry{
		ID: newPasswordID(12), Origin: origin, Username: username, Secret: sealed,
		CreatedAt: now, UpdatedAt: now,
	})
	return nil
}

type pageAccount struct {
	ID       string `json:"id"`
	Username string `json:"username"`
}

// passwordReply goes back to the page. Origin is checked there too, so a
// reply that arrives after the tab moved to another site is dropped.
type passwordReply struct {
	K        string        `json:"k"`
	Origin   string        `json:"origin"`
	Accounts []pageAccount `json:"accounts,omitempty"`
	Username string        `json:"username,omitempty"`
	Password string        `json:"password,omitempty"`
}

func (p *Passwords) reply(tabID string, r passwordReply) {
	if p.Reply == nil {
		return
	}
	b, err := json.Marshal(r)
	if err != nil {
		return
	}
	p.Reply(tabID, "window.__qtermPasswords && window.__qtermPasswords.receive("+string(b)+")")
}

type passwordMessage struct {
	K            string `json:"k"`
	ID           string `json:"id"`
	WithPassword bool   `json:"withPassword"`
	Username     string `json:"username"`
	Password     string `json:"password"`
}

// HandleMessage takes a message from a tab's password script; origin is the
// page's site as WebKit reports it.
func (p *Passwords) HandleMessage(tabID, origin, raw string) {
	origin = PageOrigin(origin)
	if origin == "" {
		return
	}
	var msg passwordMessage
	if json.Unmarshal([]byte(raw), &msg) != nil {
		return
	}
	switch msg.K {
	case "accounts":
		p.reply(tabID, passwordReply{K: "accounts", Origin: origin, Accounts: p.accountsFor(origin)})
	case "fill":
		if r, ok := p.fill(origin, msg.ID, msg.WithPassword); ok {
			r.Origin = origin
			p.reply(tabID, r)
		}
	case "submitted":
		if msg.Password == "" || len(msg.Password) > maxPasswordLen || len(msg.Username) > maxUsernameLen {
			return
		}
		p.mu.Lock()
		p.candidates[tabID] = signIn{origin: origin, username: strings.TrimSpace(msg.Username), password: msg.Password, at: p.now()}
		p.mu.Unlock()
	case "username":
		u := strings.TrimSpace(msg.Username)
		if u == "" || len(u) > maxUsernameLen {
			return
		}
		p.mu.Lock()
		p.usernames[tabID] = signIn{origin: origin, username: u, at: p.now()}
		p.mu.Unlock()
	case "settled":
		p.Settle(tabID)
	}
}

// accountsFor lists a site's saved usernames. The keychain is only touched
// when there's something to fill, so a page with a login form never makes
// the key on its own.
func (p *Passwords) accountsFor(origin string) []pageAccount {
	p.mu.Lock()
	var list []passwordEntry
	for _, e := range p.loadLocked().Entries {
		if e.Origin == origin {
			list = append(list, e)
		}
	}
	p.mu.Unlock()
	if len(list) == 0 || p.sealerOrNil() == nil {
		return []pageAccount{}
	}
	sort.SliceStable(list, func(i, j int) bool {
		if list[i].LastUsedAt != list[j].LastUsedAt {
			return list[i].LastUsedAt > list[j].LastUsedAt
		}
		return list[i].UpdatedAt > list[j].UpdatedAt
	})
	out := make([]pageAccount, 0, len(list))
	for _, e := range list {
		out = append(out, pageAccount{ID: e.ID, Username: e.Username})
	}
	return out
}

// fill answers a pick from the page's menu. The password goes only when the
// page has a field waiting for it.
func (p *Passwords) fill(origin, id string, withPassword bool) (passwordReply, bool) {
	s := p.sealerOrNil()
	if s == nil {
		return passwordReply{}, false
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	st := p.loadLocked()
	for i := range st.Entries {
		e := &st.Entries[i]
		if e.ID != id || e.Origin != origin {
			continue
		}
		if !withPassword {
			return passwordReply{K: "fill", Username: e.Username}, true
		}
		pw, ok := p.open(s, *e)
		if !ok {
			return passwordReply{}, false
		}
		e.LastUsedAt = p.now().UnixMilli()
		p.saveLocked()
		return passwordReply{K: "fill", Username: e.Username, Password: pw}, true
	}
	return passwordReply{}, false
}

// Settle is called when the tab's page moved on after a sign-in. That is
// when keeping it is offered, so a half-typed password or a form the user
// backed out of never is.
func (p *Passwords) Settle(tabID string) {
	p.mu.Lock()
	c, ok := p.candidates[tabID]
	delete(p.candidates, tabID)
	if !ok || p.now().Sub(c.at) > candidateKept {
		p.mu.Unlock()
		return
	}
	st := p.loadLocked()
	never := false
	for _, o := range st.Never {
		if o == c.origin {
			never = true
		}
	}
	if !st.OfferToSave || never {
		p.mu.Unlock()
		return
	}
	username := c.username
	if earlier, ok := p.usernames[tabID]; username == "" && ok && earlier.origin == c.origin && p.now().Sub(earlier.at) < offerKept {
		username = earlier.username
	}
	p.mu.Unlock()

	s := p.sealerOrNil()
	if s == nil {
		return
	}

	p.mu.Lock()
	var same *passwordEntry
	usedSaved := false
	for i := range st.Entries {
		e := &st.Entries[i]
		if e.Origin != c.origin {
			continue
		}
		if e.Username == username {
			same = e
		}
		if username == "" {
			if pw, ok := p.open(s, *e); ok && pw == c.password {
				usedSaved = true
			}
		}
	}
	// Already kept as it is: a saved sign-in was just used.
	if same != nil {
		if pw, ok := p.open(s, *same); ok && pw == c.password {
			same.LastUsedAt = p.now().UnixMilli()
			p.saveLocked()
			p.mu.Unlock()
			return
		}
	} else if usedSaved {
		p.mu.Unlock()
		return
	}
	id := newPasswordID(passwordOfferID)
	p.offers[id] = signIn{origin: c.origin, username: username, password: c.password, at: p.now()}
	p.mu.Unlock()

	time.AfterFunc(offerKept, func() {
		p.mu.Lock()
		delete(p.offers, id)
		p.mu.Unlock()
	})
	if p.Offer != nil {
		p.Offer(PasswordOffer{ID: id, TabID: tabID, Origin: c.origin, Username: username, Update: same != nil})
	}
}

// Forget drops what a closed tab had in flight.
func (p *Passwords) Forget(tabID string) {
	p.mu.Lock()
	delete(p.candidates, tabID)
	delete(p.usernames, tabID)
	p.mu.Unlock()
}

// Answer is the user's reply to an offer.
func (p *Passwords) Answer(id, answer string) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	offer, ok := p.offers[id]
	delete(p.offers, id)
	if !ok || answer == PasswordDismiss {
		return nil
	}
	st := p.loadLocked()
	if answer == PasswordNever {
		for _, o := range st.Never {
			if o == offer.origin {
				return nil
			}
		}
		st.Never = append(st.Never, offer.origin)
		p.saveLocked()
		return nil
	}
	s := p.sealerOrNil()
	if s == nil {
		return ErrPasswordsUnavailable
	}
	if err := p.upsertLocked(s, offer.origin, offer.username, offer.password); err != nil {
		return err
	}
	p.saveLocked()
	return nil
}

// List returns the saved accounts (no passwords) and the settings. It never
// reads the keychain.
func (p *Passwords) List() PasswordList {
	available := p.sealer != nil
	p.mu.Lock()
	defer p.mu.Unlock()
	st := p.loadLocked()
	out := PasswordList{Available: available, OfferToSave: st.OfferToSave, Accounts: []PasswordAccount{}, NeverSites: append([]string{}, st.Never...)}
	for _, e := range st.Entries {
		out.Accounts = append(out.Accounts, PasswordAccount{ID: e.ID, Origin: e.Origin, Username: e.Username, UpdatedAt: e.UpdatedAt})
	}
	sort.Slice(out.Accounts, func(i, j int) bool {
		a, b := out.Accounts[i], out.Accounts[j]
		if a.Origin != b.Origin {
			return a.Origin < b.Origin
		}
		return a.Username < b.Username
	})
	sort.Strings(out.NeverSites)
	return out
}

// Remove deletes one saved sign-in.
func (p *Passwords) Remove(id string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	st := p.loadLocked()
	kept := st.Entries[:0]
	for _, e := range st.Entries {
		if e.ID != id {
			kept = append(kept, e)
		}
	}
	if len(kept) != len(st.Entries) {
		st.Entries = kept
		p.saveLocked()
	}
}

// SetOfferToSave turns the save offer on or off.
func (p *Passwords) SetOfferToSave(on bool) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.loadLocked().OfferToSave = on
	p.saveLocked()
}

// AllowSite offers to save sign-ins for a site the user had said never to.
func (p *Passwords) AllowSite(origin string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	st := p.loadLocked()
	kept := st.Never[:0]
	for _, o := range st.Never {
		if o != origin {
			kept = append(kept, o)
		}
	}
	st.Never = kept
	p.saveLocked()
}

// Reveal returns one saved password, for copying.
func (p *Passwords) Reveal(id string) (string, error) {
	s := p.sealerOrNil()
	if s == nil {
		return "", ErrPasswordsUnavailable
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	for _, e := range p.loadLocked().Entries {
		if e.ID == id {
			if pw, ok := p.open(s, e); ok {
				return pw, nil
			}
			return "", errors.New("this password can no longer be read with the keychain key")
		}
	}
	return "", errors.New("that sign-in is no longer saved")
}

// Import keeps sign-ins read from another browser, replacing one already
// saved for the same site and username.
func (p *Passwords) Import(logins []Login) (int, error) {
	s := p.sealerOrNil()
	if s == nil {
		return 0, ErrPasswordsUnavailable
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	n := 0
	for _, l := range logins {
		origin := PageOrigin(l.URL)
		if origin == "" || l.Password == "" || len(l.Password) > maxPasswordLen {
			continue
		}
		user := l.Username
		if len(user) > maxUsernameLen {
			user = user[:maxUsernameLen]
		}
		if p.upsertLocked(s, origin, user, l.Password) == nil {
			n++
		}
	}
	if n > 0 {
		p.saveLocked()
	}
	return n, nil
}
