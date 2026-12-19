package browser

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

type fakeSealer struct{}

func (fakeSealer) Seal(plain string) (string, error) { return "sealed:" + plain, nil }
func (fakeSealer) Open(s string) (string, error) {
	if !strings.HasPrefix(s, "sealed:") {
		return "", errors.New("bad")
	}
	return strings.TrimPrefix(s, "sealed:"), nil
}

type pwHarness struct {
	p       *Passwords
	replies []string
	offers  []PasswordOffer
}

func newPWHarness(t *testing.T, sealerOK bool) *pwHarness {
	t.Helper()
	h := &pwHarness{}
	h.p = NewPasswords(t.TempDir(), func() (Sealer, error) {
		if !sealerOK {
			return nil, errors.New("no keychain")
		}
		return fakeSealer{}, nil
	})
	h.p.Reply = func(_, js string) { h.replies = append(h.replies, js) }
	h.p.Offer = func(o PasswordOffer) { h.offers = append(h.offers, o) }
	return h
}

func (h *pwHarness) send(tab, origin string, m map[string]any) {
	b, _ := json.Marshal(m)
	h.p.HandleMessage(tab, origin, string(b))
}

func (h *pwHarness) lastReply(t *testing.T) passwordReply {
	t.Helper()
	if len(h.replies) == 0 {
		t.Fatal("no reply")
	}
	js := h.replies[len(h.replies)-1]
	i, j := strings.Index(js, "receive("), strings.LastIndex(js, ")")
	var r passwordReply
	if err := json.Unmarshal([]byte(js[i+len("receive("):j]), &r); err != nil {
		t.Fatalf("reply %q: %v", js, err)
	}
	return r
}

func TestPageOrigin(t *testing.T) {
	cases := map[string]string{
		"https://Example.com/login?x=1": "https://example.com",
		"http://localhost:3000/a":       "http://localhost:3000",
		"file:///tmp/a.html":            "",
		"about:blank":                   "",
		"":                              "",
	}
	for in, want := range cases {
		if got := PageOrigin(in); got != want {
			t.Errorf("PageOrigin(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestPasswordsSaveOfferAndFill(t *testing.T) {
	h := newPWHarness(t, true)
	h.send("t1", "https://example.com/login", map[string]any{"k": "submitted", "username": "ann", "password": "pw1"})
	h.p.Settle("t1")
	if len(h.offers) != 1 || h.offers[0].Username != "ann" || h.offers[0].Origin != "https://example.com" || h.offers[0].Update {
		t.Fatalf("offers = %+v", h.offers)
	}
	if err := h.p.Answer(h.offers[0].ID, PasswordSave); err != nil {
		t.Fatal(err)
	}
	list := h.p.List()
	if len(list.Accounts) != 1 || list.Accounts[0].Username != "ann" {
		t.Fatalf("list = %+v", list)
	}

	// The file holds the sealed form only.
	raw, _ := os.ReadFile(filepath.Join(filepath.Dir(h.p.path), passwordsFile))
	if !strings.Contains(string(raw), "sealed:pw1") {
		t.Fatalf("store = %s", raw)
	}

	h.send("t2", "https://example.com/other", map[string]any{"k": "accounts"})
	r := h.lastReply(t)
	if r.K != "accounts" || len(r.Accounts) != 1 || r.Accounts[0].Username != "ann" {
		t.Fatalf("accounts reply = %+v", r)
	}
	id := r.Accounts[0].ID

	// Another site gets nothing, and can't fill this one's sign-in.
	h.send("t3", "https://evil.test/", map[string]any{"k": "accounts"})
	if r := h.lastReply(t); len(r.Accounts) != 0 {
		t.Fatalf("other site saw %+v", r.Accounts)
	}
	n := len(h.replies)
	h.send("t3", "https://evil.test/", map[string]any{"k": "fill", "id": id, "withPassword": true})
	if len(h.replies) != n {
		t.Fatal("filled on another site")
	}

	h.send("t2", "https://example.com/", map[string]any{"k": "fill", "id": id, "withPassword": false})
	if r := h.lastReply(t); r.Username != "ann" || r.Password != "" {
		t.Fatalf("username-only fill = %+v", r)
	}
	h.send("t2", "https://example.com/", map[string]any{"k": "fill", "id": id, "withPassword": true})
	if r := h.lastReply(t); r.Password != "pw1" {
		t.Fatalf("fill = %+v", r)
	}

	// Signing in again with the same password offers nothing; a new one offers an update.
	h.send("t1", "https://example.com/", map[string]any{"k": "submitted", "username": "ann", "password": "pw1"})
	h.p.Settle("t1")
	if len(h.offers) != 1 {
		t.Fatalf("offered again: %+v", h.offers)
	}
	h.send("t1", "https://example.com/", map[string]any{"k": "submitted", "username": "ann", "password": "pw2"})
	h.p.Settle("t1")
	if len(h.offers) != 2 || !h.offers[1].Update {
		t.Fatalf("update offer = %+v", h.offers)
	}
	_ = h.p.Answer(h.offers[1].ID, PasswordSave)
	if pw, _ := h.p.Reveal(id); pw != "pw2" {
		t.Fatalf("reveal = %q", pw)
	}

	h.p.Remove(id)
	if len(h.p.List().Accounts) != 0 {
		t.Fatal("not removed")
	}
}

func TestPasswordsIdentifierFirstAndNever(t *testing.T) {
	h := newPWHarness(t, true)
	h.send("t", "https://id.test/", map[string]any{"k": "username", "username": "bob@x.test"})
	h.send("t", "https://id.test/pw", map[string]any{"k": "submitted", "username": "", "password": "s3"})
	h.send("t", "https://id.test/pw", map[string]any{"k": "settled"})
	if len(h.offers) != 1 || h.offers[0].Username != "bob@x.test" {
		t.Fatalf("offers = %+v", h.offers)
	}
	_ = h.p.Answer(h.offers[0].ID, PasswordNever)
	if got := h.p.List().NeverSites; len(got) != 1 || got[0] != "https://id.test" {
		t.Fatalf("never = %v", got)
	}
	h.send("t", "https://id.test/", map[string]any{"k": "submitted", "username": "bob", "password": "x"})
	h.p.Settle("t")
	if len(h.offers) != 1 {
		t.Fatal("offered on a never site")
	}
	h.p.AllowSite("https://id.test")
	h.send("t", "https://id.test/", map[string]any{"k": "submitted", "username": "bob", "password": "x"})
	h.p.Settle("t")
	if len(h.offers) != 2 {
		t.Fatal("not offered after allowing")
	}

	h.p.SetOfferToSave(false)
	h.send("t", "https://id.test/", map[string]any{"k": "submitted", "username": "bob", "password": "y"})
	h.p.Settle("t")
	if len(h.offers) != 2 {
		t.Fatal("offered with offers off")
	}
	// The setting survives a reload.
	again := NewPasswords(filepath.Dir(h.p.path), nil)
	if again.List().OfferToSave {
		t.Fatal("offerToSave not kept")
	}
}

func TestPasswordsCandidateExpiresAndLimits(t *testing.T) {
	h := newPWHarness(t, true)
	now := time.Now()
	h.p.now = func() time.Time { return now }
	h.send("t", "https://a.test/", map[string]any{"k": "submitted", "username": "u", "password": "p"})
	now = now.Add(candidateKept + time.Second)
	h.p.Settle("t")
	if len(h.offers) != 0 {
		t.Fatal("stale sign-in offered")
	}
	h.send("t", "https://a.test/", map[string]any{"k": "submitted", "username": "u", "password": strings.Repeat("x", maxPasswordLen+1)})
	h.p.Settle("t")
	h.send("t", "about:blank", map[string]any{"k": "submitted", "username": "u", "password": "p"})
	h.p.Settle("t")
	if len(h.offers) != 0 {
		t.Fatalf("offers = %+v", h.offers)
	}
	h.send("t", "https://a.test/", map[string]any{"k": "submitted", "username": "u", "password": "p"})
	h.p.Forget("t")
	h.p.Settle("t")
	if len(h.offers) != 0 {
		t.Fatal("closed tab offered")
	}
}

func TestPasswordsWithoutKeychain(t *testing.T) {
	h := newPWHarness(t, false)
	h.send("t", "https://a.test/", map[string]any{"k": "submitted", "username": "u", "password": "p"})
	h.p.Settle("t")
	if len(h.offers) != 0 {
		t.Fatal("offered without a keychain")
	}
	if _, err := h.p.Import([]Login{{URL: "https://a.test", Username: "u", Password: "p"}}); !errors.Is(err, ErrPasswordsUnavailable) {
		t.Fatalf("import err = %v", err)
	}
}

func TestPasswordsImportAndDecryptLogins(t *testing.T) {
	type row struct{ o, u, h string }
	hexOf := func(s string) string {
		const d = "0123456789abcdef"
		out := ""
		for _, c := range []byte(s) {
			out += string(d[c>>4]) + string(d[c&15])
		}
		return out
	}
	rows := []row{
		{"https://a.test/login", "ann", hexOf("ok:one")},
		{"https://a.test/other", "ann", hexOf("ok:dup")},
		{"https://b.test/", "bo", hexOf("bad")},
		{"https://c.test/", "fed", ""},
		{"android://x@com.app/", "z", hexOf("ok:z")},
		{"https://d.test/", "dee", hexOf("ok:")},
	}
	logins, bad := decryptLogins(rows, func(b []byte) (string, bool) {
		s := string(b)
		if !strings.HasPrefix(s, "ok:") {
			return "", false
		}
		return strings.TrimPrefix(s, "ok:"), true
	}, func(r row) (string, string, string) { return r.o, r.u, r.h })
	if bad != 1 || len(logins) != 1 || logins[0].Password != "one" {
		t.Fatalf("logins = %+v bad = %d", logins, bad)
	}

	h := newPWHarness(t, true)
	n, err := h.p.Import(append(logins, Login{URL: "https://a.test/", Username: "ann", Password: "two"}, Login{URL: "ftp://x", Password: "p"}))
	if err != nil || n != 2 {
		t.Fatalf("import n=%d err=%v", n, err)
	}
	list := h.p.List()
	if len(list.Accounts) != 1 {
		t.Fatalf("accounts = %+v", list.Accounts)
	}
	if pw, _ := h.p.Reveal(list.Accounts[0].ID); pw != "two" {
		t.Fatalf("reveal = %q", pw)
	}
}

func TestGCMSealerRoundTrip(t *testing.T) {
	s, err := newGCMSealer(make([]byte, 32))
	if err != nil {
		t.Fatal(err)
	}
	a, _ := s.Seal("hunter2")
	b, _ := s.Seal("hunter2")
	if a == b {
		t.Fatal("nonce reused")
	}
	if got, err := s.Open(a); err != nil || got != "hunter2" {
		t.Fatalf("open = %q %v", got, err)
	}
	if _, err := s.Open(a[:len(a)-4] + "AAAA"); err == nil {
		t.Fatal("tampered value opened")
	}
}
