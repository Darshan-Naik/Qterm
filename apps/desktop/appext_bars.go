package main

import "sync"

// What extensions last said of their bar items and views. A script says it
// once and is up before the window is, so a window that opens or reloads
// later is told again.

type appextBarNote struct {
	extensionID string
	action      string
	params      map[string]any
}

type appextBarState struct {
	mu    sync.Mutex
	order []string
	notes map[string]appextBarNote
}

func (s *appextBarState) note(extensionID, action string, params map[string]any) {
	switch action {
	case "setLabel", "setBadge", "setVisible":
	default:
		return
	}
	item, _ := params["item"].(string)
	key := extensionID + "\x00" + action + "\x00" + item
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.notes == nil {
		s.notes = map[string]appextBarNote{}
	}
	if _, ok := s.notes[key]; !ok {
		s.order = append(s.order, key)
	}
	s.notes[key] = appextBarNote{extensionID, action, params}
}

func (s *appextBarState) all() []appextBarNote {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make([]appextBarNote, len(s.order))
	for i, key := range s.order {
		out[i] = s.notes[key]
	}
	return out
}
