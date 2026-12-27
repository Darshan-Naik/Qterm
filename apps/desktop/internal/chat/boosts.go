package chat

import "slices"

// Boosts is what a chat can spend more on, each off until the user turns it on
// for that chat. Never a default for new ones, never carried to another agent:
// both cost more than they show.
type Boosts struct {
	// Speed is a ModelSpeed id; "" is the standard speed.
	Speed string `json:"speed,omitempty"`
	// Ultracode has the agent split work over agents of its own at every turn.
	Ultracode bool `json:"ultracode,omitempty"`
}

// ModelSpeed is a faster way a model can answer, beside its standard speed.
type ModelSpeed struct {
	ID    string `json:"id"`
	Label string `json:"label"`
}

// On is what of the boosts a model has. The rest stays turned on for when one
// that has it is picked again. model may be nil when it isn't known.
func (b Boosts) On(model *ModelInfo) Boosts {
	if model == nil {
		return Boosts{}
	}
	if !slices.ContainsFunc(model.Speeds, func(s ModelSpeed) bool { return s.ID == b.Speed }) {
		b.Speed = ""
	}
	b.Ultracode = b.Ultracode && model.Ultracode
	return b
}

// Boosts is what the user turned on for a chat, whether or not its model has it.
func (m *Manager) Boosts(sessionID string) Boosts {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.get(sessionID).boosts
}

// SetBoosts replaces what is turned on.
func (m *Manager) SetBoosts(sessionID string, boosts Boosts) State {
	m.mu.Lock()
	c := m.get(sessionID)
	c.boosts = boosts
	st := m.metaLocked(c)
	m.mu.Unlock()
	m.emitMeta(sessionID, st)
	return st
}
