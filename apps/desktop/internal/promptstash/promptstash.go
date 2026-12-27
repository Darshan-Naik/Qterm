// Package promptstash keeps prompts the user set aside to finish or send
// later. One stash for the whole app: a prompt put away in one session can be
// picked up in another.
//
// It is a folder with a file per prompt, so one is never lost with another and
// putting one away doesn't rewrite the rest. Attachments go in a file of their
// own beside it: they can be megabytes, and the list only needs their names.
package promptstash

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"

	"qterm/internal/fsx"
)

// Max is how many prompts it holds.
const Max = 100

const (
	promptExt     = ".json"
	attachmentExt = ".files.json"
	// Prompts can hold anything the user typed: readable by them alone.
	fileMode   = 0o600
	folderMode = 0o700
)

// Attachment is an image or PDF that goes with a prompt.
type Attachment struct {
	Name      string `json:"name"`
	MediaType string `json:"mediaType"`
	// Data is base64, without the data: prefix.
	Data string `json:"data"`
}

// Draft is what a message box holds. Comments on a diff are in the text.
type Draft struct {
	Text        string       `json:"text"`
	Attachments []Attachment `json:"attachments"`
}

// Prompt is a stashed one as a list shows it: its attachments by name only.
type Prompt struct {
	ID          string   `json:"id"`
	Text        string   `json:"text"`
	Attachments []string `json:"attachments"`
	// ProjectID is where it was written, for showing where it is from.
	ProjectID string `json:"projectId,omitempty"`
	CreatedAt int64  `json:"createdAt"` // unix ms
}

// Store is the stash in one folder. Read from disk once; every change after
// that goes through here.
type Store struct {
	dir string

	mu      sync.Mutex
	loaded  bool
	prompts []Prompt // newest first
}

// New is the stash kept in dir, which need not exist yet.
func New(dir string) *Store { return &Store{dir: dir} }

// List is what is stashed, newest first.
func (s *Store) List() []Prompt {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.load()
	return slices.Clone(s.prompts)
}

// Add puts a draft away.
func (s *Store) Add(draft Draft, projectID string) error {
	if strings.TrimSpace(draft.Text) == "" && len(draft.Attachments) == 0 {
		return errors.New("there is nothing to stash")
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.load()
	if len(s.prompts) >= Max {
		return fmt.Errorf("the stash holds %d prompts. Remove one first", Max)
	}
	prompt := Prompt{
		ID:          uuid.NewString(),
		Text:        draft.Text,
		Attachments: make([]string, len(draft.Attachments)),
		ProjectID:   projectID,
		CreatedAt:   time.Now().UnixMilli(),
	}
	for i, a := range draft.Attachments {
		prompt.Attachments[i] = a.Name
	}
	if err := os.MkdirAll(s.dir, folderMode); err != nil {
		return err
	}
	// Attachments first: a listed prompt always has the ones it names.
	if len(draft.Attachments) > 0 {
		if err := writeJSON(s.file(prompt.ID, attachmentExt), draft.Attachments); err != nil {
			return err
		}
	}
	if err := writeJSON(s.file(prompt.ID, promptExt), prompt); err != nil {
		_ = os.Remove(s.file(prompt.ID, attachmentExt))
		return err
	}
	s.prompts = append([]Prompt{prompt}, s.prompts...)
	return nil
}

// Take gets a prompt back out of the stash; nil when it isn't there.
func (s *Store) Take(id string) (*Draft, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.load()
	at := s.indexOf(id)
	if at < 0 {
		return nil, nil
	}
	draft := &Draft{Text: s.prompts[at].Text, Attachments: []Attachment{}}
	if len(s.prompts[at].Attachments) > 0 {
		// Left where it is when they can't be read, rather than lost in part.
		if err := readJSON(s.file(id, attachmentExt), &draft.Attachments); err != nil {
			return nil, err
		}
	}
	return draft, s.removeAt(at)
}

// Remove throws a prompt away.
func (s *Store) Remove(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.load()
	if at := s.indexOf(id); at >= 0 {
		return s.removeAt(at)
	}
	return nil
}

func (s *Store) indexOf(id string) int {
	return slices.IndexFunc(s.prompts, func(p Prompt) bool { return p.ID == id })
}

func (s *Store) removeAt(at int) error {
	id := s.prompts[at].ID
	if err := os.Remove(s.file(id, promptExt)); err != nil && !os.IsNotExist(err) {
		return err
	}
	_ = os.Remove(s.file(id, attachmentExt))
	s.prompts = slices.Delete(s.prompts, at, at+1)
	return nil
}

func (s *Store) file(id, ext string) string { return filepath.Join(s.dir, id+ext) }

func (s *Store) load() {
	if s.loaded {
		return
	}
	s.loaded = true
	entries, err := os.ReadDir(s.dir)
	if err != nil {
		return // nothing stashed yet
	}
	for _, e := range entries {
		id, ok := strings.CutSuffix(e.Name(), promptExt)
		if !ok || strings.HasSuffix(e.Name(), attachmentExt) {
			continue
		}
		var p Prompt
		// Its name is what the rest go by: one that says another is no use.
		if err := readJSON(filepath.Join(s.dir, e.Name()), &p); err != nil || p.ID != id {
			continue
		}
		if p.Attachments == nil {
			p.Attachments = []string{}
		}
		s.prompts = append(s.prompts, p)
	}
	slices.SortStableFunc(s.prompts, func(a, b Prompt) int { return int(b.CreatedAt - a.CreatedAt) })
}

func writeJSON(path string, v any) error {
	data, err := json.Marshal(v)
	if err != nil {
		return err
	}
	return fsx.WriteFileAtomic(path, data, fileMode)
}

func readJSON(path string, v any) error {
	data, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	return json.Unmarshal(data, v)
}
