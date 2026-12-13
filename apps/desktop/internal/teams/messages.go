package teams

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// Message kinds recorded in the team coordination log.
const (
	MessageKindMessage = "message"
	MessageKindReport  = "report"
	MessageKindUser    = "user"
	MessageKindRelay   = "relay"

	// MaxMessagesPerTeam bounds the per-team ring buffer on disk and in memory.
	MaxMessagesPerTeam = 200
)

// MessageRecord is one coordination message delivered within a team.
type MessageRecord struct {
	ID               string `json:"id"`
	TeamID           string `json:"teamId"`
	FromSessionID    string `json:"fromSessionId,omitempty"`
	ToSessionID      string `json:"toSessionId,omitempty"`
	FromName         string `json:"fromName,omitempty"`
	ToName           string `json:"toName,omitempty"`
	Kind             string `json:"kind"`
	Body             string `json:"body"`
	RelayToSessionID string `json:"relayToSessionId,omitempty"`
	TS               int64  `json:"ts"`
}

// MessageStore persists a bounded per-team ring buffer under <dataDir>/team-messages/<teamId>.json.
type MessageStore struct {
	mu     sync.Mutex
	dir    string
	byTeam map[string][]MessageRecord
}

// NewMessageStore opens a team message store backed by dataDir.
func NewMessageStore(dataDir string) *MessageStore {
	return &MessageStore{
		dir:    filepath.Join(dataDir, "team-messages"),
		byTeam: map[string][]MessageRecord{},
	}
}

func safeTeamFilename(teamID string) (string, error) {
	id := strings.TrimSpace(teamID)
	if id == "" || strings.ContainsAny(id, `/\`) || strings.Contains(id, "..") {
		return "", fmt.Errorf("invalid team id")
	}
	return id + ".json", nil
}

func newMessageID() string {
	var b [6]byte
	_, _ = rand.Read(b[:])
	return "tm-" + hex.EncodeToString(b[:])
}

func (s *MessageStore) loadLocked(teamID string) ([]MessageRecord, error) {
	if cached, ok := s.byTeam[teamID]; ok {
		return cached, nil
	}
	name, err := safeTeamFilename(teamID)
	if err != nil {
		return nil, err
	}
	data, err := os.ReadFile(filepath.Join(s.dir, name))
	if err != nil {
		if os.IsNotExist(err) {
			s.byTeam[teamID] = []MessageRecord{}
			return s.byTeam[teamID], nil
		}
		return nil, err
	}
	var list []MessageRecord
	if err := json.Unmarshal(data, &list); err != nil {
		list = []MessageRecord{}
	}
	if len(list) > MaxMessagesPerTeam {
		list = list[len(list)-MaxMessagesPerTeam:]
	}
	s.byTeam[teamID] = list
	return list, nil
}

func (s *MessageStore) saveLocked(teamID string, list []MessageRecord) error {
	name, err := safeTeamFilename(teamID)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(s.dir, 0o755); err != nil {
		return err
	}
	data, err := json.MarshalIndent(list, "", "  ")
	if err != nil {
		return err
	}
	target := filepath.Join(s.dir, name)
	tmp := target + ".tmp"
	if err := os.WriteFile(tmp, data, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, target)
}

// Append adds rec to its team's ring buffer, capping at MaxMessagesPerTeam, and persists it.
func (s *MessageStore) Append(rec MessageRecord) (MessageRecord, error) {
	rec.TeamID = strings.TrimSpace(rec.TeamID)
	if _, err := safeTeamFilename(rec.TeamID); err != nil {
		return MessageRecord{}, err
	}
	if rec.ID == "" {
		rec.ID = newMessageID()
	}
	if rec.TS == 0 {
		rec.TS = time.Now().UnixMilli()
	}
	rec.Body = strings.TrimSpace(rec.Body)

	s.mu.Lock()
	defer s.mu.Unlock()
	list, err := s.loadLocked(rec.TeamID)
	if err != nil {
		return MessageRecord{}, err
	}
	list = append(list, rec)
	if len(list) > MaxMessagesPerTeam {
		list = append([]MessageRecord(nil), list[len(list)-MaxMessagesPerTeam:]...)
	}
	s.byTeam[rec.TeamID] = list
	if err := s.saveLocked(rec.TeamID, list); err != nil {
		return MessageRecord{}, err
	}
	return rec, nil
}

// List returns the recorded messages for teamID in chronological order.
func (s *MessageStore) List(teamID string) []MessageRecord {
	teamID = strings.TrimSpace(teamID)
	if _, err := safeTeamFilename(teamID); err != nil {
		return []MessageRecord{}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	list, err := s.loadLocked(teamID)
	if err != nil || len(list) == 0 {
		return []MessageRecord{}
	}
	out := make([]MessageRecord, len(list))
	copy(out, list)
	return out
}

// DeleteTeam removes cached and persisted messages for teamID.
func (s *MessageStore) DeleteTeam(teamID string) {
	teamID = strings.TrimSpace(teamID)
	name, err := safeTeamFilename(teamID)
	if err != nil {
		return
	}
	s.mu.Lock()
	delete(s.byTeam, teamID)
	s.mu.Unlock()
	_ = os.Remove(filepath.Join(s.dir, name))
}
