package webdoor

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"io/fs"
	"mime"
	"net"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/coder/websocket"
)

// The door for the user's other devices. It listens on this computer alone too:
// what brings a phone to it is the user's own Tailscale (internal/phonedoor).
//
// Getting in takes two things:
//   - being on the user's network, signed in as the user. Tailscale says who it
//     is in a header, which it lets no device write itself. One that belongs to
//     nobody (a tagged server), another person on a shared network and the
//     internet have no such header, or another name in it.
//   - a token of its own, which a device gets once, for a key the user showed it.
//     A program on this computer can write any header it likes, so the first is
//     on top of this and never instead of it.
//
// What it doesn't stop: whoever holds a device that was let in, unlocked; and a
// program that runs here as the user, which can do all this opens anyway. A
// device that was let in had a terminal here. Removing it ends that, and not
// what it may have left behind.

// Outside are the rules of a door for the user's other devices.
type Outside struct {
	// Address is where its pages are, as the devices see it:
	// "https://mac.tail1.ts.net:19543". Nothing else is answered.
	Address string
	// Login is the one person who may come in.
	Login string
	// Devices are those let in, which outlives the door.
	Devices *Devices
	// Changed is told when one comes, goes or is let in.
	Changed func()

	policy string
}

// OpenOutside opens the door for other devices, and gives the address on this
// computer that is to be brought to them.
func (s *Server) OpenOutside(o Outside) (string, error) {
	host, ok := strings.CutPrefix(o.Address, "https://")
	if !ok || host == "" || o.Login == "" || o.Devices == nil {
		return "", errors.New("there is nobody to open to")
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.ln != nil {
		return "", errors.New("already open")
	}
	if err := s.hasPage(); err != nil {
		return "", err
	}
	page, err := fs.ReadFile(s.Pages, Page)
	if err != nil {
		return "", err
	}
	o.policy = policyOf(page, host)
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return "", err
	}
	if err := s.listenLocked(ln, s.handler(map[string]string{host: o.Address}, &o)); err != nil {
		return "", err
	}
	s.out = &o
	return "http://" + ln.Addr().String(), nil
}

// Invite gives an address that lets one device in, and until when. The one
// before it is no good from then on.
func (s *Server) Invite() (string, time.Time, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.out == nil {
		return "", time.Time{}, errors.New("It isn't on.")
	}
	s.keys = nil
	return s.out.Address + "/#key=" + s.keyLocked(), time.Now().Add(keyFor), nil
}

// LetGo ends the pages of a device that was removed.
func (s *Server) LetGo(device string) {
	s.mu.Lock()
	var gone []*websocket.Conn
	for c, d := range s.links {
		if d == device {
			gone = append(gone, c)
		}
	}
	s.mu.Unlock()
	for _, c := range gone {
		_ = c.CloseNow()
	}
}

// Joined are the devices with a page open now.
func (s *Server) Joined() map[string]bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := map[string]bool{}
	for _, d := range s.links {
		out[d] = true
	}
	return out
}

func (o *Outside) changed() {
	if o.Changed != nil {
		o.Changed()
	}
}

// admits reports whether Tailscale says it is the user.
func (o *Outside) admits(r *http.Request) bool {
	// From the internet, were the port ever opened to it.
	if len(r.Header.Values("Tailscale-Funnel-Request")) > 0 {
		return false
	}
	said := r.Header.Values("Tailscale-User-Login")
	if len(said) != 1 {
		return false
	}
	// Written as in an email when it has more than plain letters.
	login, err := new(mime.WordDecoder).DecodeHeader(said[0])
	return err == nil && login != "" && login == o.Login
}

// A phone that slept is gone without a word, and what is meant for it would pile up.
const (
	askEvery     = 30 * time.Second
	answerWithin = time.Minute
)

// stillThere lets go of a page that no longer answers, and tells of one that does.
func stillThere(ctx context.Context, c *websocket.Conn, seen func()) {
	every := time.NewTicker(askEvery)
	defer every.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-every.C:
			within, cancel := context.WithTimeout(ctx, answerWithin)
			err := c.Ping(within)
			cancel()
			if err != nil {
				_ = c.CloseNow()
				return
			}
			seen()
		}
	}
}

var inlineScript = regexp.MustCompile(`(?s)<script>(.*?)</script>`)

// policyOf is what the page may load and run: its own files, and the one script
// written in it. Pictures come from anywhere, as people's do.
func policyOf(page []byte, host string) string {
	scripts := "'self' 'wasm-unsafe-eval'"
	for _, m := range inlineScript.FindAllSubmatch(page, -1) {
		sum := sha256.Sum256(m[1])
		scripts += " 'sha256-" + base64.StdEncoding.EncodeToString(sum[:]) + "'"
	}
	return strings.Join([]string{
		"default-src 'self'",
		"script-src " + scripts,
		"style-src 'self' 'unsafe-inline'",
		"img-src 'self' data: blob: https:",
		"media-src 'self' data: blob:",
		"font-src 'self' data:",
		// Some browsers don't count a socket to the same place as 'self'.
		"connect-src 'self' blob: data: wss://" + host,
		"worker-src 'self' blob:",
		"object-src 'none'",
		"base-uri 'none'",
		"form-action 'none'",
		"frame-ancestors 'none'",
	}, "; ")
}

// tries counts those that came to nothing. Nobody guesses 32 bytes, but nobody
// has to be let try either.
type tries []time.Time

const (
	maxTries    = 10
	triesWithin = time.Minute
)

func (t *tries) add(now time.Time) {
	if *t = append(*t, now); len(*t) > maxTries {
		*t = (*t)[len(*t)-maxTries:]
	}
}

func (t tries) tooMany(now time.Time) bool {
	return len(t) >= maxTries && now.Sub(t[len(t)-maxTries]) < triesWithin
}

// deviceName is what a browser says it is, in words: "iPhone, Safari".
func deviceName(agent string) string {
	pick := func(of [][2]string, other string) string {
		for _, o := range of {
			if strings.Contains(agent, o[0]) {
				return o[1]
			}
		}
		return other
	}
	// The order matters: most claim to be several.
	device := pick([][2]string{
		{"iPhone", "iPhone"}, {"iPad", "iPad"}, {"Android", "Android"}, {"CrOS", "Chromebook"},
		{"Macintosh", "Mac"}, {"Windows", "Windows PC"}, {"Linux", "Linux"},
	}, "Device")
	browser := pick([][2]string{
		{"Edg", "Edge"}, {"OPR/", "Opera"}, {"SamsungBrowser", "Samsung Internet"}, {"Firefox", "Firefox"}, {"FxiOS", "Firefox"},
		{"CriOS", "Chrome"}, {"Chrome", "Chrome"}, {"Safari", "Safari"},
	}, "")
	if browser == "" {
		return device
	}
	return device + ", " + browser
}
