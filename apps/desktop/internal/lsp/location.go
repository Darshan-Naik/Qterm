package lsp

import (
	"encoding/json"
	"fmt"
	"os"
	"strings"
)

// Position is a place in a document, both zero-based; Character counts
// UTF-16 units, as the protocol does.
type Position struct {
	Line      int `json:"line"`
	Character int `json:"character"`
}

// Location is a definition's place in a file on disk.
type Location struct {
	Path  string
	Start Position
	End   Position
}

type wireRange struct {
	Start Position `json:"start"`
	End   Position `json:"end"`
}

// wireLocation is a Location or a LocationLink, whichever the server sends.
type wireLocation struct {
	URI                  string     `json:"uri"`
	Range                *wireRange `json:"range"`
	TargetURI            string     `json:"targetUri"`
	TargetRange          *wireRange `json:"targetRange"`
	TargetSelectionRange *wireRange `json:"targetSelectionRange"`
}

// parseLocations reads a definition's result: one location, a list of them,
// a list of links, or null.
func parseLocations(raw json.RawMessage) []Location {
	var items []wireLocation
	if json.Unmarshal(raw, &items) != nil {
		var one wireLocation
		if json.Unmarshal(raw, &one) != nil {
			return nil
		}
		items = []wireLocation{one}
	}
	out := make([]Location, 0, len(items))
	for _, it := range items {
		uri, r := it.URI, it.Range
		if it.TargetURI != "" {
			uri, r = it.TargetURI, it.TargetSelectionRange
			if r == nil {
				r = it.TargetRange
			}
		}
		if r == nil || !strings.HasPrefix(uri, "file://") {
			continue
		}
		out = append(out, Location{Path: uriToPath(uri), Start: r.Start, End: r.End})
	}
	return out
}

// Definition asks the file's language server where the symbol at pos is
// defined. The file needn't be open: it is lent to the server from disk, or
// from text when the caller has unsaved edits, for the length of the request.
func (m *Manager) Definition(projectID, projectPath, absPath string, pos Position, text *string) ([]Location, error) {
	languageID := LanguageIDForPath(absPath)
	st := m.Ensure(projectID, projectPath, languageID)
	if st.State != StateReady {
		return nil, notReady(st)
	}
	e := m.entry(projectID, languageID)
	if e == nil {
		return nil, errNotRunning
	}
	conn, docs := e.live()
	if conn == nil {
		return nil, errNotRunning
	}
	body := ""
	if text != nil {
		body = *text
	} else if !docs.editorHas(absPath) {
		raw, err := os.ReadFile(absPath)
		if err != nil {
			return nil, fmt.Errorf("The file could not be read.")
		}
		body = string(raw)
	}
	uri := docs.borrow(pathToURI(absPath), languageID, body)
	defer docs.release(uri)
	raw, err := conn.Request("textDocument/definition", map[string]interface{}{
		"textDocument": map[string]interface{}{"uri": uri},
		"position":     pos,
	})
	if err != nil {
		return nil, err
	}
	return parseLocations(raw), nil
}
