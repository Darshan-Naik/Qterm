package webdoor

import (
	"context"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"github.com/coder/websocket"
)

const (
	outsideAt = "https://mac.tail1.ts.net:19543"
	owner     = "ada@example.com"
)

type outsideDoor struct {
	s    *Server
	base string // its address on this computer
	file string
}

// outsideDoorAt opens one with the devices in file.
func outsideDoorAt(t *testing.T, file string) *outsideDoor {
	t.Helper()
	s := &Server{
		Pages: fstest.MapFS{"browser.html": {Data: []byte("<script>boot()</script>")}, "assets/a.js": {Data: []byte("1")}},
		Serve: func(c io.ReadWriteCloser) { _, _ = io.Copy(c, c) },
	}
	base, err := s.OpenOutside(Outside{Address: outsideAt, Login: owner, Devices: ReadDevices(file)})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(s.Close)
	return &outsideDoor{s: s, base: base, file: file}
}

func openedOutside(t *testing.T) *outsideDoor {
	// Not t.TempDir: a page that is let go notes when it was here, after the test.
	dir, err := os.MkdirTemp("", "webdoor")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { time.Sleep(20 * time.Millisecond); _ = os.RemoveAll(dir) })
	return outsideDoorAt(t, filepath.Join(dir, "devices.json"))
}

// asOwner are the headers of the page's own requests, as they come by way of Tailscale.
func asOwner(change ...string) map[string]string {
	h := map[string]string{
		"Host": strings.TrimPrefix(outsideAt, "https://"), "Origin": outsideAt, "Tailscale-User-Login": owner,
		"User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1",
	}
	for i := 0; i < len(change); i += 2 {
		if h[change[i]] = change[i+1]; change[i+1] == "" {
			delete(h, change[i])
		}
	}
	return h
}

func (d *outsideDoor) key(t *testing.T) string {
	t.Helper()
	address, until, err := d.s.Invite()
	if err != nil || until.Before(time.Now()) {
		t.Fatal(err, until)
	}
	key, ok := strings.CutPrefix(address, outsideAt+"/#key=")
	if !ok {
		t.Fatal("invited somewhere else")
	}
	return key
}

// letIn lets a device in and gives its token.
func (d *outsideDoor) letIn(t *testing.T) string {
	t.Helper()
	code, got := ask(t, "POST", d.base+"/engine/login", `{"key":"`+d.key(t)+`"}`, asOwner())
	if code != 200 {
		t.Fatal(code, got)
	}
	return strings.Split(got, `"`)[3]
}

func (d *outsideDoor) link(t *testing.T, token string, headers map[string]string) (*websocket.Conn, error) {
	t.Helper()
	ctx, done := context.WithTimeout(t.Context(), 5*time.Second)
	defer done()
	h := http.Header{}
	for k, v := range headers {
		if k != "Host" {
			h.Set(k, v)
		}
	}
	c, _, err := websocket.Dial(ctx, d.base+"/engine/link", &websocket.DialOptions{HTTPHeader: h, Host: headers["Host"]})
	if err != nil {
		return nil, err
	}
	_ = c.Write(ctx, websocket.MessageText, []byte(token))
	_ = c.Write(ctx, websocket.MessageBinary, []byte("hi"))
	if _, _, err = c.Read(ctx); err != nil {
		return nil, err
	}
	t.Cleanup(func() { _ = c.CloseNow() })
	return c, nil
}

func TestOnlyTheOwnersDevicesGetAsFarAsTheKey(t *testing.T) {
	d := openedOutside(t)
	body := `{"key":"` + d.key(t) + `"}`
	local, _ := url.Parse(d.base)
	for name, headers := range map[string]map[string]string{
		"another person on the network": asOwner("Tailscale-User-Login", "bob@example.com"),
		"a tagged device":               asOwner("Tailscale-User-Login", ""),
		"the internet":                  asOwner("Tailscale-User-Login", "", "Tailscale-Funnel-Request", "?1"),
		"the internet, with a name":     asOwner("Tailscale-Funnel-Request", "?1"),
		"this computer, by its address": asOwner("Host", local.Host, "Origin", d.base),
		"another port of the same name": asOwner("Host", "mac.tail1.ts.net"),
		"a page at another port":        asOwner("Origin", "https://mac.tail1.ts.net"),
		"the same place without a lock": asOwner("Origin", "http://mac.tail1.ts.net:19543"),
		"another site":                  asOwner("Origin", "https://evil.example"),
		"no page at all":                asOwner("Origin", ""),
		"the owner, in other letters":   asOwner("Tailscale-User-Login", "ADA@example.com"),
		"a name that can't be made out": asOwner("Tailscale-User-Login", "=?x?q?ada?="),
	} {
		if code, _ := ask(t, "POST", d.base+"/engine/login", body, headers); code != 403 {
			t.Errorf("%s: %d", name, code)
		}
		if _, err := d.link(t, "x", headers); err == nil || !strings.Contains(err.Error(), "403") {
			t.Errorf("%s, linking: %v", name, err)
		}
	}
	// Not even the page is there for anyone else.
	if code, _ := ask(t, "GET", d.base+"/", "", asOwner("Tailscale-User-Login", "bob@example.com")); code != 403 {
		t.Errorf("the page, for another person: %d", code)
	}
	if code, got := ask(t, "POST", d.base+"/engine/login", body, asOwner()); code != 200 {
		t.Errorf("the owner, after all that: %d %s", code, got)
	}
}

func TestTwoNamesAreNobody(t *testing.T) {
	d := openedOutside(t)
	r, _ := http.NewRequest("GET", d.base+"/", nil)
	r.Host = strings.TrimPrefix(outsideAt, "https://")
	r.Header["Tailscale-User-Login"] = []string{owner, "bob@example.com"}
	res, err := http.DefaultClient.Do(r)
	if err != nil {
		t.Fatal(err)
	}
	_ = res.Body.Close()
	if res.StatusCode != 403 {
		t.Error(res.StatusCode)
	}
}

func TestANameWithMoreThanPlainLetters(t *testing.T) {
	o := Outside{Login: "zoë@example.com"}
	r, _ := http.NewRequest("GET", "/", nil)
	r.Header.Set("Tailscale-User-Login", "=?utf-8?q?zo=C3=AB@example.com?=")
	if !o.admits(r) {
		t.Error("its owner isn't known")
	}
}

func TestAnInvitationIsForOneDeviceAndNotForLong(t *testing.T) {
	d := openedOutside(t)
	try := func(key string) int {
		code, _ := ask(t, "POST", d.base+"/engine/login", `{"key":"`+key+`"}`, asOwner())
		return code
	}
	used := d.key(t)
	if try(used) != 200 || try(used) != 401 {
		t.Error("it isn't good once, and once only")
	}
	before, after := d.key(t), d.key(t)
	if try(before) != 401 {
		t.Error("one that was replaced still works")
	}
	for k := range d.s.keys {
		d.s.keys[k] = time.Now().Add(-time.Second)
	}
	if try(after) != 401 {
		t.Error("an old one still works")
	}
}

func TestGuessingIsCutShort(t *testing.T) {
	d := openedOutside(t)
	key := d.key(t)
	for range maxTries {
		if code, _ := ask(t, "POST", d.base+"/engine/login", `{"key":"00"}`, asOwner()); code != 401 {
			t.Fatal(code)
		}
	}
	if code, _ := ask(t, "POST", d.base+"/engine/login", `{"key":"`+key+`"}`, asOwner()); code != 429 {
		t.Errorf("after too many: %d", code)
	}
	for i := range d.s.badKeys {
		d.s.badKeys[i] = time.Now().Add(-2 * triesWithin)
	}
	if code, _ := ask(t, "POST", d.base+"/engine/login", `{"key":"`+key+`"}`, asOwner()); code != 200 {
		t.Errorf("a while later: %d", code)
	}
}

func TestGuessingATokenIsCutShort(t *testing.T) {
	d := openedOutside(t)
	token := d.letIn(t)
	for range maxTries {
		if _, err := d.link(t, "wrong", asOwner()); websocket.CloseStatus(err) != websocket.StatusPolicyViolation {
			t.Fatal(err)
		}
	}
	// To come back later, and not that it isn't known.
	if _, err := d.link(t, token, asOwner()); websocket.CloseStatus(err) != websocket.StatusTryAgainLater {
		t.Error(err)
	}
}

func TestADeviceStaysLetInOverARestart(t *testing.T) {
	d := openedOutside(t)
	token := d.letIn(t)
	if _, err := d.link(t, token, asOwner()); err != nil {
		t.Fatal(err)
	}
	d.s.Close()
	d = outsideDoorAt(t, d.file)
	if _, err := d.link(t, token, asOwner()); err != nil {
		t.Errorf("after a restart: %v", err)
	}
	raw, _ := os.ReadFile(d.file)
	st, _ := os.Stat(d.file)
	if strings.Contains(string(raw), token) || st.Mode().Perm() != 0o600 {
		t.Errorf("kept as %v, with the token in it: %v", st.Mode(), strings.Contains(string(raw), token))
	}
	if got := d.s.out.Devices.List(); len(got) != 1 || got[0].Name != "iPhone, Safari" || got[0].Hash != "" {
		t.Errorf("listed as %+v", got)
	}
}

func TestOneThatIsRemovedIsOutAtOnce(t *testing.T) {
	d := openedOutside(t)
	token, other := d.letIn(t), d.letIn(t)
	c, err := d.link(t, token, asOwner())
	if err != nil {
		t.Fatal(err)
	}
	stays, err := d.link(t, other, asOwner())
	if err != nil {
		t.Fatal(err)
	}
	id := d.s.out.Devices.List()[1].ID
	if !d.s.Joined()[id] {
		t.Error("it isn't said to be here")
	}
	if err := d.s.out.Devices.Remove(id); err != nil {
		t.Fatal(err)
	}
	began := time.Now()
	d.s.LetGo(id)
	if _, _, err := c.Read(t.Context()); err == nil || time.Since(began) > 2*time.Second {
		t.Errorf("its page went on: %v after %v", err, time.Since(began))
	}
	if _, err := d.link(t, token, asOwner()); websocket.CloseStatus(err) != websocket.StatusPolicyViolation {
		t.Errorf("it came back: %v", err)
	}
	if err := stays.Write(t.Context(), websocket.MessageBinary, []byte("hi")); err != nil {
		t.Error(err)
	}
	if _, _, err := stays.Read(t.Context()); err != nil {
		t.Errorf("another went with it: %v", err)
	}
	if got := ReadDevices(d.file).List(); len(got) != 1 {
		t.Errorf("saved: %+v", got)
	}
}

func TestScanningAgainIsTheSameDevice(t *testing.T) {
	d := openedOutside(t)
	token := d.letIn(t)
	open, err := d.link(t, token, asOwner())
	if err != nil {
		t.Fatal(err)
	}
	id := d.s.out.Devices.List()[0].ID
	if code, _ := ask(t, "POST", d.base+"/engine/login", `{"key":"`+d.key(t)+`","had":"`+token+`"}`, asOwner()); code != 200 {
		t.Fatal(code)
	}
	if got := d.s.out.Devices.List(); len(got) != 1 || got[0].ID != id {
		t.Errorf("%+v", got)
	}
	if _, err := d.link(t, token, asOwner()); err == nil {
		t.Error("what it had before still works")
	}
	// The page it had open is still that device's, and goes with it.
	d.s.LetGo(id)
	if _, _, err := open.Read(t.Context()); err == nil {
		t.Error("a page was left that is on no list")
	}
}

func TestOneNotSeenForLongIsOut(t *testing.T) {
	d := openedOutside(t)
	token := d.letIn(t)
	devices := d.s.out.Devices
	devices.now = func() time.Time { return time.Now().Add(unusedFor - time.Hour) }
	if _, err := d.link(t, token, asOwner()); err != nil {
		t.Errorf("within the time: %v", err)
	}
	// Having been here starts the time anew.
	devices.now = func() time.Time { return time.Now().Add(unusedFor + time.Hour) }
	if _, err := d.link(t, token, asOwner()); err != nil {
		t.Errorf("seen since: %v", err)
	}
	devices.now = func() time.Time { return time.Now().Add(3 * unusedFor) }
	if _, err := d.link(t, token, asOwner()); websocket.CloseStatus(err) != websocket.StatusPolicyViolation {
		t.Errorf("long gone, and let in: %v", err)
	}
	if got := devices.List(); len(got) != 0 {
		t.Errorf("still listed: %+v", got)
	}
}

func TestClosingLetsEveryPageGo(t *testing.T) {
	d := openedOutside(t)
	c, err := d.link(t, d.letIn(t), asOwner())
	if err != nil {
		t.Fatal(err)
	}
	began := time.Now()
	d.s.Close()
	if _, _, err := c.Read(t.Context()); err == nil || time.Since(began) > 2*time.Second {
		t.Errorf("%v after %v", err, time.Since(began))
	}
	if _, _, err := d.s.Invite(); err == nil {
		t.Error("invited to a door that is shut")
	}
}

func TestADamagedListLetsNobodyIn(t *testing.T) {
	d := openedOutside(t)
	token := d.letIn(t)
	d.s.Close()
	if err := os.WriteFile(d.file, []byte(`[{"id":"a","hash":""},`), 0o600); err != nil {
		t.Fatal(err)
	}
	d = outsideDoorAt(t, d.file)
	for _, try := range []string{token, ""} {
		if _, err := d.link(t, try, asOwner()); err == nil {
			t.Errorf("let in with %d letters", len(try))
		}
	}
}

func TestThePageRunsOnlyWhatIsItsOwn(t *testing.T) {
	d := openedOutside(t)
	r, _ := http.NewRequest("GET", d.base+"/", nil)
	for k, v := range asOwner() {
		r.Header.Set(k, v)
	}
	r.Host = strings.TrimPrefix(outsideAt, "https://")
	res, err := http.DefaultClient.Do(r)
	if err != nil {
		t.Fatal(err)
	}
	_ = res.Body.Close()
	policy := res.Header.Get("Content-Security-Policy")
	for _, want := range []string{"default-src 'self'", "script-src 'self' 'wasm-unsafe-eval' 'sha256-", "wss://mac.tail1.ts.net:19543", "frame-ancestors 'none'"} {
		if !strings.Contains(policy, want) {
			t.Errorf("no %q in %q", want, policy)
		}
	}
	if strings.Contains(strings.Split(policy, "style-src")[0], "unsafe-inline") {
		t.Error("any script runs")
	}
}

// The browser's own door keeps to this computer, with a door for others open or not.
func TestTheDoorForThisComputerAnswersNobodyElse(t *testing.T) {
	_, base, key := door(t)
	if code, _ := ask(t, "POST", base+"/engine/login", `{"key":"`+key+`"}`, asOwner()); code != 403 {
		t.Errorf("by way of Tailscale: %d", code)
	}
}

func TestWhatADeviceIsCalled(t *testing.T) {
	for agent, want := range map[string]string{
		asOwner()["User-Agent"]: "iPhone, Safari",
		"Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 CriOS/140.0 Mobile/15E148 Safari/604.1":     "iPhone, Chrome",
		"Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36": "Android, Chrome",
		"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36 Edg/140.0":                  "Windows PC, Edge",
		"Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:140.0) Gecko/20100101 Firefox/140.0":                                   "Mac, Firefox",
		"curl/8": "Device",
	} {
		if got := deviceName(agent); got != want {
			t.Errorf("%s: %s", want, got)
		}
	}
}
