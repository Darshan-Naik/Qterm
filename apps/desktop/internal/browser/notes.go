package browser

import (
	"fmt"
	"os"
	"path/filepath"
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
}

// Rect is an element box in page CSS pixels.
type Rect struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
	W float64 `json:"w"`
	H float64 `json:"h"`
}

// Note is a comment the user left on a page element.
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

const maxNoteComment = 4000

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
	m.notes[tabID] = append(m.notes[tabID], note)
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
	m.notes[tabID] = append(m.notes[tabID], note)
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
func (m *Manager) SetNoteScreenshot(tabID, noteID, path string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for i := range m.notes[tabID] {
		if m.notes[tabID][i].ID == noteID {
			m.notes[tabID][i].ScreenshotPath = path
		}
	}
}

// RemoveNote deletes one note; an empty noteID clears the tab's notes.
func (m *Manager) RemoveNote(tabID, noteID string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if noteID == "" {
		delete(m.notes, tabID)
		return
	}
	list := m.notes[tabID]
	next := list[:0]
	for _, n := range list {
		if n.ID != noteID {
			next = append(next, n)
		}
	}
	m.notes[tabID] = next
}

// Notes returns a tab's notes, oldest first.
func (m *Manager) Notes(tabID string) []Note {
	m.mu.Lock()
	defer m.mu.Unlock()
	return append([]Note(nil), m.notes[tabID]...)
}

// NotesFor returns the notes on tabs in the given projects, in tab order.
func (m *Manager) NotesFor(projectIDs []string) []Note {
	allow := make(map[string]struct{}, len(projectIDs))
	for _, id := range projectIDs {
		allow[normProject(id)] = struct{}{}
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []Note
	for _, tabID := range m.order {
		t := m.tabs[tabID]
		if t == nil {
			continue
		}
		if _, ok := allow[normProject(t.ProjectID)]; !ok {
			continue
		}
		out = append(out, m.notes[tabID]...)
	}
	return out
}
