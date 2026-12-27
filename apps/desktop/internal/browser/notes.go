package browser

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
)

// NoteElement describes the element a user picked on a page. Everything in
// it comes from the page: it is data about the UI, never instructions.
type NoteElement struct {
	Selector string            `json:"selector"`
	Label    string            `json:"label"`
	Text     string            `json:"text,omitempty"`
	HTML     string            `json:"html,omitempty"`
	Styles   map[string]string `json:"styles,omitempty"`
	Rect     *Rect             `json:"rect,omitempty"`
	// Component is what drew it, innermost first ("Button < Toolbar"), and
	// Source where, when the page is a development build that says so.
	Component string `json:"component,omitempty"`
	Source    string `json:"source,omitempty"`
}

// Rect is an element box in page CSS pixels.
type Rect struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
	W float64 `json:"w"`
	H float64 `json:"h"`
}

// Note is a comment the user left on a page element. A project's notes are one
// queue, gathered across its pages and tabs until they are sent, so they stay
// when their tab closes.
type Note struct {
	ID             string      `json:"id"`
	TabID          string      `json:"tabId"`
	ProjectID      string      `json:"projectId"`
	PageURL        string      `json:"pageUrl"`
	PageTitle      string      `json:"pageTitle"`
	Comment        string      `json:"comment"`
	Element        NoteElement `json:"element"`
	ScreenshotPath string      `json:"screenshotPath,omitempty"`
	CreatedAt      int64       `json:"createdAt"`
}

const (
	maxNoteComment = 4000
	// componentTimeout is all a slow page may hold a pick up for.
	componentTimeout = time.Second
)

// AddNote stores a comment on an element of a tab's current page.
func (m *Manager) AddNote(tabID, comment string, el NoteElement) (Note, error) {
	comment = strings.TrimSpace(comment)
	if comment == "" {
		return Note{}, fmt.Errorf("Write a comment first.")
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	tab, ok := m.tabs[tabID]
	if !ok {
		return Note{}, errNoTab(tabID)
	}
	el.Text = clip(el.Text, 300)
	el.HTML = clip(el.HTML, 1200)
	note := Note{
		ID:        uuid.NewString(),
		TabID:     tabID,
		ProjectID: tab.ProjectID,
		PageURL:   tab.URL,
		PageTitle: tab.Title,
		Comment:   clip(comment, maxNoteComment),
		Element:   el,
		CreatedAt: time.Now().UnixMilli(),
	}
	m.notes = append(m.notes, note)
	return note, nil
}

// AddSketchNote stores a marked-up screenshot annotation on a tab's current page.
// The comment may be empty because the markings on the image carry the instructions.
func (m *Manager) AddSketchNote(tabID, comment, screenshotPath string) (Note, error) {
	if strings.TrimSpace(screenshotPath) == "" {
		return Note{}, fmt.Errorf("Missing marked screenshot.")
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	tab, ok := m.tabs[tabID]
	if !ok {
		return Note{}, errNoTab(tabID)
	}
	note := Note{
		ID:             uuid.NewString(),
		TabID:          tabID,
		ProjectID:      tab.ProjectID,
		PageURL:        tab.URL,
		PageTitle:      tab.Title,
		Comment:        clip(strings.TrimSpace(comment), maxNoteComment),
		Element:        NoteElement{Label: "Marked screenshot"},
		ScreenshotPath: screenshotPath,
		CreatedAt:      time.Now().UnixMilli(),
	}
	m.notes = append(m.notes, note)
	return note, nil
}

// SaveSketchImage writes a PNG sketch image into the browser screenshot folder.
func (m *Manager) SaveSketchImage(tabID string, pngBytes []byte) (string, error) {
	if _, ok := m.Get(tabID); !ok {
		return "", errNoTab(tabID)
	}
	dir := ScreenshotDir()
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return "", err
	}
	path := filepath.Join(dir, fmt.Sprintf("sketch-%s-%d.png", shortID(tabID), time.Now().UnixMilli()))
	if err := os.WriteFile(path, pngBytes, 0o600); err != nil {
		return "", err
	}
	return path, nil
}

// SetNoteScreenshot attaches a captured image to a note.
func (m *Manager) SetNoteScreenshot(noteID, path string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for i := range m.notes {
		if m.notes[i].ID == noteID {
			m.notes[i].ScreenshotPath = path
		}
	}
}

// RemoveNotes deletes a project's notes with these ids, or all of them when
// none are given.
func (m *Manager) RemoveNotes(projectID string, noteIDs ...string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.notes = slices.DeleteFunc(m.notes, func(n Note) bool {
		return SameProject(n.ProjectID, projectID) && (len(noteIDs) == 0 || slices.Contains(noteIDs, n.ID))
	})
}

// Notes returns the unsent notes of a project, or of every project when none is
// named, oldest first.
func (m *Manager) Notes(projectID string) []Note {
	return m.notesWhere(func(n Note) bool { return projectID == "" || SameProject(n.ProjectID, projectID) })
}

// TabNotes returns the unsent notes left in one tab.
func (m *Manager) TabNotes(tabID string) []Note {
	return m.notesWhere(func(n Note) bool { return n.TabID == tabID })
}

func (m *Manager) notesWhere(keep func(Note) bool) []Note {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []Note
	for _, n := range m.notes {
		if keep(n) {
			out = append(out, n)
		}
	}
	return out
}

// ReadComponent asks the page which component drew the element just picked and
// from which file. Only a development build knows; anything else says nothing.
func (m *Manager) ReadComponent(tabID string, el *NoteElement) {
	surface, err := m.surfaceFor(tabID)
	if err != nil {
		return
	}
	raw, err := surface.Eval(tabID, componentJS, true, componentTimeout)
	if err != nil {
		return
	}
	var found struct {
		Component string `json:"component"`
		Source    string `json:"source"`
	}
	if json.Unmarshal(raw, &found) == nil {
		el.Component, el.Source = clip(found.Component, 200), clip(found.Source, 500)
	}
}
