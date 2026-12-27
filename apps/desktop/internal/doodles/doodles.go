// Package doodles keeps the doodle: a small scene for the occasion that stands
// on the chat box, the same for everyone. It is read live from apps/doodles on
// the repo's default branch. index.json lists them with their dates, so ones
// for later can wait in it: of those whose time it is, the one that started
// last is shown.
package doodles

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"strings"
	"sync"
	"time"

	"qterm/internal/fsx"
	"qterm/internal/repofiles"
)

const (
	folder    = "apps/doodles"
	indexFile = "index.json"
	guideFile = "README.md"
	keptFile  = "doodles.json"

	firstLook = 4 * time.Second
	lookEvery = 30 * time.Minute
	lookFor   = time.Minute
	// Whose time it is, between looks.
	tickEvery = time.Minute
	// Pages are fetched this long before their time, so one starts on the dot
	// even where GitHub can't be reached just then.
	ahead = 3 * 24 * time.Hour

	// MaxPageBytes is how large a doodle's page may be.
	MaxPageBytes = 1024 * 1024
)

// A dev build follows the working tree instead, as it is edited.
const (
	devFirstLook = 500 * time.Millisecond
	devLookEvery = 5 * time.Second
)

var idPattern = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,39}$`)

// Doodle is the one to show now, as the windows see it.
type Doodle struct {
	ID string `json:"id"`
	// Rev changes with its content.
	Rev string `json:"rev"`
	// Headline is said in place of the New tab's greeting; "" leaves that be.
	Headline string `json:"headline"`
	// Preview is one an agent is trying, on this Mac only.
	Preview bool `json:"preview"`
}

type listed struct {
	ID       string    `json:"id"`
	Headline string    `json:"headline,omitempty"`
	From     time.Time `json:"from"`
	Until    time.Time `json:"until"`
}

type page struct {
	Sha  string `json:"sha"`
	HTML string `json:"html"`
}

// kept is what was read last. It stays up until its time is over, however
// long GitHub can't be reached.
type kept struct {
	Listed []listed        `json:"listed"`
	Pages  map[string]page `json:"pages"`
}

// Options is what the app gives the service.
type Options struct {
	DataDir string
	// Name is the user's, for pages that greet them.
	Name func() string
	// OnChange hears the doodle to show each time it changes; nil for none.
	OnChange func(*Doodle)
	// Dir reads them from a folder on disk instead (a dev build).
	Dir string
}

// Service knows which doodle is out.
type Service struct {
	opts Options
	src  source
	now  func() time.Time

	mu      sync.Mutex
	kept    kept
	preview *page
	// previewHeadline goes with preview.
	previewHeadline string

	tellMu sync.Mutex
	told   *Doodle

	stopOnce sync.Once
	stop     chan struct{}
}

// New opens on the doodles read last time.
func New(opts Options) *Service {
	s := &Service{opts: opts, now: time.Now, stop: make(chan struct{})}
	if opts.Dir != "" {
		s.src = diskSource(opts.Dir)
	} else {
		s.src = repoSource{repofiles.New()}
	}
	if data, err := os.ReadFile(s.path()); err == nil {
		var saved kept
		if json.Unmarshal(data, &saved) == nil {
			s.kept = saved
		}
	}
	s.told = s.Current()
	return s
}

func (s *Service) path() string { return filepath.Join(s.opts.DataDir, keptFile) }

// Start looks shortly after launch and then every half hour.
func (s *Service) Start() {
	first, every := firstLook, lookEvery
	if s.opts.Dir != "" {
		first, every = devFirstLook, devLookEvery
	}
	go func() {
		look := time.NewTimer(first)
		defer look.Stop()
		tick := time.NewTicker(tickEvery)
		defer tick.Stop()
		for {
			select {
			case <-s.stop:
				return
			case <-look.C:
				s.look()
				look.Reset(every)
			case <-tick.C:
				s.tell()
			}
		}
	}()
}

// Stop ends the looking.
func (s *Service) Stop() { s.stopOnce.Do(func() { close(s.stop) }) }

// shown is the doodle to show and its page.
func (s *Service) shown() (*Doodle, string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.preview != nil {
		return &Doodle{ID: "preview", Rev: s.preview.Sha, Headline: s.previewHeadline, Preview: true}, s.preview.HTML
	}
	now := s.now()
	var due *listed
	for i := range s.kept.Listed {
		d := &s.kept.Listed[i]
		if now.Before(d.From) || !now.Before(d.Until) {
			continue
		}
		if _, ok := s.kept.Pages[d.ID]; !ok {
			continue
		}
		// The one listed last, of any that start together.
		if due == nil || !d.From.Before(due.From) {
			due = d
		}
	}
	if due == nil {
		return nil, ""
	}
	p := s.kept.Pages[due.ID]
	return &Doodle{ID: due.ID, Rev: p.Sha, Headline: due.Headline}, p.HTML
}

// Current is the doodle to show now, or nil.
func (s *Service) Current() *Doodle {
	d, _ := s.shown()
	if d != nil && d.Headline != "" {
		d.Headline = fillText(d.Headline, wordsFor(s.name(), s.now()))
	}
	return d
}

// Page is the current doodle's page for a sandboxed frame, or "" once rev is
// no longer the one that is out.
func (s *Service) Page(rev string, look Look) string {
	d, html := s.shown()
	if d == nil || d.Rev != rev {
		return ""
	}
	return buildPage(html, s.name(), look, s.now())
}

func (s *Service) name() string {
	if s.opts.Name == nil {
		return ""
	}
	return strings.TrimSpace(s.opts.Name())
}

func (s *Service) tell() {
	s.tellMu.Lock()
	defer s.tellMu.Unlock()
	now := s.Current()
	if reflect.DeepEqual(now, s.told) {
		return
	}
	s.told = now
	if s.opts.OnChange != nil {
		s.opts.OnChange(now)
	}
}

// Preview shows a page on this Mac only, until EndPreview.
func (s *Service) Preview(html, headline string) error {
	if len(html) > MaxPageBytes {
		return errors.New("A doodle can be 1 MB at most.")
	}
	s.mu.Lock()
	s.preview = &page{Sha: repofiles.BlobSha([]byte(html)), HTML: html}
	s.previewHeadline = headline
	s.mu.Unlock()
	s.tell()
	return nil
}

// EndPreview goes back to the doodle that is out, if any.
func (s *Service) EndPreview() {
	s.mu.Lock()
	s.preview = nil
	s.mu.Unlock()
	s.tell()
}

// look reads the folder again. Whatever fails, what was read last stays.
func (s *Service) look() {
	if err := s.read(); err != nil {
		println("doodles:", err.Error())
	}
	s.tell()
}

func (s *Service) read() error {
	ctx, cancel := context.WithTimeout(context.Background(), lookFor)
	defer cancel()
	files, err := s.src.list(ctx)
	if err != nil {
		return err
	}
	sha, ok := files[indexFile]
	if !ok {
		return nil
	}
	index, err := s.src.read(ctx, indexFile, sha)
	if err != nil {
		return err
	}
	list, err := parseIndex(index)
	if err != nil {
		return err
	}
	s.mu.Lock()
	before := s.kept
	s.mu.Unlock()
	next := kept{Listed: list, Pages: map[string]page{}}
	now := s.now()
	for _, d := range list {
		name := d.ID + ".html"
		sha, ok := files[name]
		if !ok || !now.Before(d.Until) || d.From.Sub(now) > ahead {
			continue
		}
		if known, ok := before.Pages[d.ID]; ok && known.Sha == sha {
			next.Pages[d.ID] = known
			continue
		}
		html, err := s.src.read(ctx, name, sha)
		if err != nil {
			return err
		}
		if len(html) > MaxPageBytes {
			println("doodles:", d.ID, "is over 1 MB")
			continue
		}
		next.Pages[d.ID] = page{Sha: sha, HTML: string(html)}
	}
	if reflect.DeepEqual(next, before) {
		return nil
	}
	s.mu.Lock()
	s.kept = next
	s.mu.Unlock()
	data, err := json.Marshal(next)
	if err != nil {
		return err
	}
	return fsx.WriteFileAtomic(s.path(), data, 0o644)
}

// Times in index.json without a zone are by each user's own clock: midnight is
// their midnight.
var timeLayouts = []string{"2006-01-02T15:04", "2006-01-02T15:04:05", "2006-01-02"}

func parseTime(text string) (time.Time, bool) {
	if t, err := time.Parse(time.RFC3339, text); err == nil {
		return t.UTC(), true
	}
	for _, layout := range timeLayouts {
		if t, err := time.ParseInLocation(layout, text, time.Local); err == nil {
			return t.UTC(), true
		}
	}
	return time.Time{}, false
}

// parseIndex skips an entry it can't read: one mistake must not take the
// others down.
func parseIndex(data []byte) ([]listed, error) {
	var raw []json.RawMessage
	if err := json.Unmarshal(data, &raw); err != nil {
		return nil, errors.New(indexFile + " isn't a list.")
	}
	out := []listed{}
	for _, item := range raw {
		var e struct{ ID, Headline, From, Until string }
		err := json.Unmarshal(item, &e)
		from, okFrom := parseTime(e.From)
		until, okUntil := parseTime(e.Until)
		if err != nil || !idPattern.MatchString(e.ID) || !okFrom || !okUntil || !from.Before(until) {
			println("doodles: skipped an entry:", string(item))
			continue
		}
		out = append(out, listed{ID: e.ID, Headline: e.Headline, From: from, Until: until})
	}
	return out, nil
}
