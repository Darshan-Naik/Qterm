package phonedoor

import (
	"context"
	"crypto/tls"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"github.com/coder/websocket"

	"qterm/internal/tailnet/tailnettest"
	"qterm/internal/webdoor"
)

const entry = tailnettest.Name + ":19543"

func newDoor(t *testing.T, dir string) *Door {
	t.Helper()
	d := New(dir, &webdoor.Server{
		Pages: fstest.MapFS{"browser.html": {Data: []byte("page")}},
		Serve: func(c io.ReadWriteCloser) { _, _ = io.Copy(c, c) },
	}, func() {})
	d.within, d.again = time.Minute, []time.Duration{10 * time.Millisecond}
	t.Cleanup(d.Quit)
	return d
}

func folder(t *testing.T) string {
	t.Helper()
	// Not t.TempDir: a page that is let go notes when it was here, after the test.
	dir, err := os.MkdirTemp("", "phonedoor")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { time.Sleep(20 * time.Millisecond); _ = os.RemoveAll(dir) })
	return dir
}

func turnedOn(t *testing.T, dir string) *Door {
	t.Helper()
	d := newDoor(t, dir)
	if err := d.TurnOn(); err != nil {
		t.Fatal(err)
	}
	return d
}

func until(t *testing.T, what string, ok func() bool) {
	t.Helper()
	for range 600 {
		if ok() {
			return
		}
		time.Sleep(50 * time.Millisecond)
	}
	t.Fatal("never: " + what)
}

// theirs is an entry the user made, at a port.
func theirs(port string) tailnettest.Config {
	return tailnettest.Config{
		TCP: map[string]map[string]bool{port: {"HTTPS": true}},
		Web: map[string]tailnettest.Web{tailnettest.Name + ":" + port: {Handlers: map[string]tailnettest.Handler{"/": {Proxy: "http://127.0.0.1:3000"}}}},
	}
}

// phone is a browser on a device of somebody's, which finds the computer by way
// of the network: over TLS, and with what Tailscale says of who it is.
type phone struct {
	t      *testing.T
	who    tailnettest.From
	client *http.Client
}

func newPhone(t *testing.T, fake *tailnettest.Fake) *phone {
	p := &phone{t: t, who: tailnettest.From{Login: tailnettest.Owner}}
	network := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		to := fake.Served().Web[r.Host].Handlers["/"].Proxy
		if to == "" {
			http.Error(w, "nothing here", http.StatusBadGateway)
			return
		}
		tailnettest.Bring(to, func() tailnettest.From { return p.who }).ServeHTTP(w, r)
	}))
	network.StartTLS()
	t.Cleanup(network.Close)
	p.client = &http.Client{Transport: &http.Transport{
		TLSClientConfig: &tls.Config{InsecureSkipVerify: true},
		DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
			return new(net.Dialer).DialContext(ctx, "tcp", network.Listener.Addr().String())
		},
	}}
	return p
}

func (p *phone) signIn(address string) (token string, code int) {
	p.t.Helper()
	at, key, _ := strings.Cut(address, "/#key=")
	r, _ := http.NewRequest("POST", at+"/engine/login", strings.NewReader(`{"key":"`+key+`"}`))
	r.Header.Set("Origin", at)
	r.Header.Set("Tailscale-User-Login", tailnettest.Owner) // as anyone might claim
	res, err := p.client.Do(r)
	if err != nil {
		p.t.Fatal(err)
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(res.Body)
	if res.StatusCode != 200 {
		return "", res.StatusCode
	}
	return strings.Split(string(raw), `"`)[3], 200
}

func (p *phone) link(at, token string) (*websocket.Conn, error) {
	ctx, done := context.WithTimeout(p.t.Context(), 20*time.Second)
	defer done()
	c, _, err := websocket.Dial(ctx, at+"/engine/link", &websocket.DialOptions{HTTPClient: p.client, HTTPHeader: http.Header{"Origin": {at}}})
	if err != nil {
		return nil, err
	}
	_ = c.Write(ctx, websocket.MessageText, []byte(token))
	_ = c.Write(ctx, websocket.MessageBinary, []byte("hi"))
	_, _, err = c.Read(ctx)
	return c, err
}

func TestUntouchedUntilItIsTurnedOn(t *testing.T) {
	fake := tailnettest.Install(t)
	d := newDoor(t, folder(t))
	d.Start()
	if _, err := d.Invite(); err == nil {
		t.Error("invited while off")
	}
	d.Quit()
	if got := fake.Asked(); got != "" {
		t.Errorf("asked Tailscale:\n%s", got)
	}
}

func TestADeviceComesInByWayOfTheNetwork(t *testing.T) {
	fake := tailnettest.Install(t)
	d := turnedOn(t, folder(t))
	p := newPhone(t, fake)
	if s := d.Status(); s.State != On || !s.Wanted || s.Address != "https://"+entry {
		t.Fatalf("%+v", s)
	}
	invited, err := d.Invite()
	if err != nil || len(invited.Code) < 21 || len(invited.Code[0]) != len(invited.Code) {
		t.Fatal(err, len(invited.Code))
	}
	for name, who := range map[string]tailnettest.From{
		"another person": {Login: "bob@example.com"}, "a tagged device": {}, "the internet": {Funnel: true},
	} {
		if p.who = who; true {
			if _, code := p.signIn(invited.Address); code != 403 {
				t.Errorf("%s: %d", name, code)
			}
		}
	}
	p.who = tailnettest.From{Login: tailnettest.Owner}
	token, code := p.signIn(invited.Address)
	if code != 200 {
		t.Fatal(code)
	}
	c, err := p.link(d.address, token)
	if err != nil {
		t.Fatal(err)
	}
	s := d.Status()
	if len(s.Devices) != 1 || !s.Devices[0].Here {
		t.Fatalf("%+v", s.Devices)
	}
	if err := d.Remove(s.Devices[0].ID); err != nil {
		t.Fatal(err)
	}
	if _, _, err := c.Read(t.Context()); err == nil {
		t.Error("its page went on")
	}
	if c, err := p.link(d.address, token); websocket.CloseStatus(err) != websocket.StatusPolicyViolation {
		t.Errorf("it came back: %v %v", c, err)
	}
}

func TestOffLetsEveryPageGoAndLeavesTheUsersOwnEntries(t *testing.T) {
	fake := tailnettest.Install(t)
	before := theirs("443")
	fake.Serve(before)
	dir := folder(t)
	d := turnedOn(t, dir)
	p := newPhone(t, fake)
	invited, _ := d.Invite()
	token, _ := p.signIn(invited.Address)
	c, err := p.link(d.address, token)
	if err != nil {
		t.Fatal(err)
	}
	if err := d.TurnOff(); err != nil {
		t.Fatal(err)
	}
	if _, _, err := c.Read(t.Context()); err == nil {
		t.Error("its page went on")
	}
	if got := fake.Served(); !reflect.DeepEqual(got, before) {
		t.Errorf("left %+v", got)
	}
	if s := d.Status(); s.State != Ready || s.Wanted {
		t.Errorf("%+v", s)
	}
	// And stays off.
	again := newDoor(t, dir)
	again.Start()
	if again.wanted() {
		t.Error("on again by itself")
	}
}

func TestQuittingAndStartingAgain(t *testing.T) {
	fake := tailnettest.Install(t)
	dir := folder(t)
	d := turnedOn(t, dir)
	p := newPhone(t, fake)
	invited, _ := d.Invite()
	token, _ := p.signIn(invited.Address)
	at := d.address
	d.Quit()
	if got := fake.Served(); len(got.Web)+len(got.TCP) != 0 {
		t.Errorf("quit, and left %+v", got)
	}
	d = newDoor(t, dir)
	d.Start()
	until(t, "on again", d.on)
	if d.address != at {
		t.Errorf("at %s, where the device doesn't look", d.address)
	}
	if _, err := p.link(at, token); err != nil {
		t.Errorf("the device is out: %v", err)
	}
}

func TestACrashIsPutRight(t *testing.T) {
	fake := tailnettest.Install(t)
	dir := folder(t)
	d := turnedOn(t, dir)
	left := fake.Served()
	d.web.Close() // as good as gone: nothing of it was told to Tailscale

	p := newPhone(t, fake)
	if _, err := p.link("https://"+entry, "x"); err == nil {
		t.Error("something answers")
	}
	d = newDoor(t, dir)
	d.Start()
	until(t, "on again", d.on)
	now := fake.Served()
	if len(now.Web) != 1 || reflect.DeepEqual(now, left) {
		t.Errorf("%+v, was %+v", now, left)
	}

	// Turned off meanwhile, what was left is taken away.
	d.web.Close()
	if err := os.WriteFile(filepath.Join(dir, "phone.json"), []byte(strings.Replace(read(t, dir), `"on": true`, `"on": false`, 1)), 0o600); err != nil {
		t.Fatal(err)
	}
	newDoor(t, dir).Start()
	until(t, "cleaned up", func() bool { return len(fake.Served().Web) == 0 })
}

func read(t *testing.T, dir string) string {
	raw, err := os.ReadFile(filepath.Join(dir, "phone.json"))
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

func TestNeverWhereTheInternetCanReach(t *testing.T) {
	fake := tailnettest.Install(t)
	fake.Serve(tailnettest.Config{AllowFunnel: map[string]bool{entry: true}})
	d := newDoor(t, folder(t))
	if err := d.TurnOn(); err != errPublic || d.on() || d.wanted() {
		t.Errorf("turned on: %v", err)
	}
	if got := fake.Asked(); strings.Contains(got, "--bg") || strings.Contains(got, "funnel") {
		t.Errorf("asked:\n%s", got)
	}

	// Opened to it later, it is closed as soon as that is seen.
	fake.Serve(tailnettest.Config{})
	if err := d.TurnOn(); err != nil {
		t.Fatal(err)
	}
	served := fake.Served()
	served.AllowFunnel = map[string]bool{entry: true}
	fake.Serve(served)
	if s := d.Status(); s.State != CantBeHad || s.Why != errPublic.Error() || d.on() {
		t.Errorf("%+v", s)
	}
	if _, err := d.Invite(); err == nil {
		t.Error("still invites")
	}
}

func TestAPortOfTheUsersIsNotTaken(t *testing.T) {
	fake := tailnettest.Install(t)
	before := theirs("19543")
	fake.Serve(before)
	dir := folder(t)
	d := turnedOn(t, dir)
	if d.address != "https://"+tailnettest.Name+":19544" {
		t.Errorf("at %s", d.address)
	}
	if err := d.TurnOff(); err != nil {
		t.Fatal(err)
	}
	if got := fake.Served(); !reflect.DeepEqual(got, before) {
		t.Errorf("left %+v", got)
	}

	// The one devices know is the user's by now: it says so, and moves nothing.
	before = theirs("19544")
	fake.Serve(before)
	if err := d.TurnOn(); err == nil || !strings.Contains(err.Error(), "19544") {
		t.Errorf("%v", err)
	}
	if got := fake.Served(); !reflect.DeepEqual(got, before) {
		t.Errorf("changed %+v", got)
	}
}

func TestAnEntryTheUserChangedIsTheirs(t *testing.T) {
	fake := tailnettest.Install(t)
	d := turnedOn(t, folder(t))
	after := theirs("19543")
	fake.Serve(after)
	if err := d.TurnOff(); err != nil {
		t.Fatal(err)
	}
	if got := fake.Served(); !reflect.DeepEqual(got, after) {
		t.Errorf("left %+v", got)
	}
}

func TestWhatTailscaleSaysIsPassedOn(t *testing.T) {
	fake := tailnettest.Install(t)
	d := newDoor(t, folder(t))
	fake.Refuse("Access denied: serve config denied")
	if err := d.TurnOn(); err == nil || err.Error() != "Access denied: serve config denied" {
		t.Errorf("%v", err)
	}
	if d.on() || d.wanted() {
		t.Error("on all the same")
	}
	if s := d.Status(); s.State != Ready || s.Why != "Access denied: serve config denied" {
		t.Errorf("%+v", s)
	}
	fake.Refuse("")
	fake.Ignore()
	if err := d.TurnOn(); err == nil || d.on() {
		t.Errorf("taken at its word: %v", err)
	}
}

func TestWhatIsMissingIsSaid(t *testing.T) {
	fake := tailnettest.Install(t)
	d := newDoor(t, folder(t))
	ok := tailnettest.StatusOf(tailnettest.Name, tailnettest.Owner)
	for answer, want := range map[string]string{
		ok:                              Ready,
		`{"BackendState":"NeedsLogin"}`: SignedOut,
		`{"BackendState":"Stopped","Self":{"DNSName":"mac.tail1.ts.net."}}`: SignedOut,
		strings.Replace(ok, `["mac.tail1.ts.net"]`, "null", 1):              NoHTTPS,
		strings.Replace(ok, `"UserID":7`, `"UserID":7,"Tags":["tag:x"]`, 1): CantBeHad,
		"?": CantBeHad,
	} {
		fake.Status(answer)
		if s := d.Status(); s.State != want {
			t.Errorf("%s: %+v", answer, s)
		}
		if want != Ready {
			if err := d.TurnOn(); err == nil {
				t.Errorf("turned on, %s", want)
			}
		}
	}
	if len(fake.Served().Web) != 0 {
		t.Error("served something")
	}
}

func TestAnotherAccountOrNameIsNoticed(t *testing.T) {
	fake := tailnettest.Install(t)
	for _, now := range []string{
		tailnettest.StatusOf(tailnettest.Name, "bob@example.com"),
		tailnettest.StatusOf("mac-2.tail1.ts.net", tailnettest.Owner),
	} {
		fake.Status(tailnettest.StatusOf(tailnettest.Name, tailnettest.Owner))
		d := turnedOn(t, folder(t))
		fake.Status(now)
		if s := d.Status(); s.State != CantBeHad || s.Why == "" || d.on() {
			t.Errorf("%+v", s)
		}
	}
}

func TestTailscaleOffForAWhileIsNotTheEnd(t *testing.T) {
	fake := tailnettest.Install(t)
	d := turnedOn(t, folder(t))
	fake.Status(`{"BackendState":"Stopped"}`)
	if s := d.Status(); s.State != SignedOut || !s.Wanted {
		t.Errorf("%+v", s)
	}
	fake.Status(tailnettest.StatusOf(tailnettest.Name, tailnettest.Owner))
	if s := d.Status(); s.State != On {
		t.Errorf("%+v", s)
	}
}

func TestItWaitsForTailscaleAtAStart(t *testing.T) {
	fake := tailnettest.Install(t)
	dir := folder(t)
	turnedOn(t, dir).Quit()
	fake.Status(`{"BackendState":"Starting"}`)
	d := newDoor(t, dir)
	d.Start()
	until(t, "a try that fails", func() bool { d.mu.Lock(); defer d.mu.Unlock(); return d.why != "" })
	fake.Status(tailnettest.StatusOf(tailnettest.Name, tailnettest.Owner))
	until(t, "on again", d.on)
}
