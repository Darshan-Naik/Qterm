package orchestrators

import (
	"bufio"
	"bytes"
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

// Kinds recorded in the orchestrator coordination log. Every event on a team lands
// here: what members said to each other, what the user said to them, who was
// hired and released, gates, and the app's own notes.
const (
	MessageKindBrief        = "brief"
	MessageKindHire         = "hire"
	MessageKindDismiss      = "dismiss"
	MessageKindHandoff      = "handoff"
	MessageKindQuestion     = "question"
	MessageKindAnswer       = "answer"
	MessageKindProgress     = "progress"
	MessageKindResult       = "result"
	MessageKindBlocked      = "blocked"
	MessageKindGateRequest  = "gate-request"
	MessageKindGateDecision = "gate-decision"
	MessageKindUser         = "user"
	MessageKindRelay        = "relay"
	MessageKindNote         = "note"

	// Older logs used these two for every member message and report.
	MessageKindMessage = "message"
	MessageKindReport  = "report"

	// maxBody keeps one pasted file from making the log unreadable.
	maxBody      = 8000
	maxArtifacts = 40
)

// MessageRecord is one entry in an orchestrator's coordination log.
type MessageRecord struct {
	ID               string   `json:"id"`
	OrchestratorID   string   `json:"orchestratorId"`
	FromSessionID    string   `json:"fromSessionId,omitempty"`
	ToSessionID      string   `json:"toSessionId,omitempty"`
	FromName         string   `json:"fromName,omitempty"`
	ToName           string   `json:"toName,omitempty"`
	Kind             string   `json:"kind"`
	Body             string   `json:"body"`
	Artifacts        []string `json:"artifacts,omitempty"`
	RelayToSessionID string   `json:"relayToSessionId,omitempty"`
	TS               int64    `json:"ts"`
}

// MessageStore keeps each orchestrator's log as append-only JSONL under
// <dataDir>/orchestrator-messages/<orchestratorId>.jsonl. The log outlives the
// orchestrator: it is the only durable account of what its team did.
type MessageStore struct {
	mu  sync.Mutex
	dir string
	// oldDir holds the logs of when orchestrators were called teams.
	oldDir         string
	byOrchestrator map[string][]MessageRecord
}

// NewMessageStore opens an orchestrator message store backed by dataDir.
func NewMessageStore(dataDir string) *MessageStore {
	return &MessageStore{
		dir:            filepath.Join(dataDir, "orchestrator-messages"),
		oldDir:         filepath.Join(dataDir, "team-messages"),
		byOrchestrator: map[string][]MessageRecord{},
	}
}

func safeOrchestratorID(orchestratorID string) (string, error) {
	id := strings.TrimSpace(orchestratorID)
	if id == "" || strings.ContainsAny(id, `/\`) || strings.Contains(id, "..") {
		return "", fmt.Errorf("invalid orchestrator id")
	}
	return id, nil
}

func newMessageID() string {
	var b [6]byte
	_, _ = rand.Read(b[:])
	return "tm-" + hex.EncodeToString(b[:])
}

func (s *MessageStore) logPath(id string) string { return filepath.Join(s.dir, id+".jsonl") }

// readLog reads one folder's log of an orchestrator: the JSONL file, after any
// entries from the older single JSON array. A malformed line (a hard kill
// mid-write) is skipped rather than costing the whole history.
func readLog(dir, id string) []MessageRecord {
	list := []MessageRecord{}
	if data, err := os.ReadFile(filepath.Join(dir, id+".json")); err == nil {
		var legacy []MessageRecord
		if json.Unmarshal(data, &legacy) == nil {
			list = append(list, legacy...)
		}
	}
	data, err := os.ReadFile(filepath.Join(dir, id+".jsonl"))
	if err != nil {
		return list
	}
	sc := bufio.NewScanner(bytes.NewReader(data))
	sc.Buffer(make([]byte, 64*1024), 4*1024*1024)
	for sc.Scan() {
		line := bytes.TrimSpace(sc.Bytes())
		if len(line) == 0 {
			continue
		}
		var rec MessageRecord
		if json.Unmarshal(line, &rec) == nil && rec.ID != "" {
			list = append(list, rec)
		}
	}
	return list
}

func (s *MessageStore) loadLocked(orchestratorID string) ([]MessageRecord, error) {
	if cached, ok := s.byOrchestrator[orchestratorID]; ok {
		return cached, nil
	}
	id, err := safeOrchestratorID(orchestratorID)
	if err != nil {
		return nil, err
	}
	list := append(readLog(s.oldDir, id), readLog(s.dir, id)...)
	for i := range list {
		list[i].OrchestratorID = id
	}
	s.byOrchestrator[orchestratorID] = list
	return list, nil
}

func clampBody(body string) string {
	body = strings.TrimSpace(body)
	if len(body) > maxBody {
		return body[:maxBody] + "\n… [truncated]"
	}
	return body
}

// Append adds rec to its orchestrator's log and writes it to disk.
func (s *MessageStore) Append(rec MessageRecord) (MessageRecord, error) {
	id, err := safeOrchestratorID(rec.OrchestratorID)
	if err != nil {
		return MessageRecord{}, err
	}
	rec.OrchestratorID = id
	if rec.ID == "" {
		rec.ID = newMessageID()
	}
	if rec.TS == 0 {
		rec.TS = time.Now().UnixMilli()
	}
	if strings.TrimSpace(rec.Kind) == "" {
		rec.Kind = MessageKindNote
	}
	rec.Body = clampBody(rec.Body)
	if len(rec.Artifacts) > maxArtifacts {
		rec.Artifacts = rec.Artifacts[:maxArtifacts]
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	list, err := s.loadLocked(id)
	if err != nil {
		return MessageRecord{}, err
	}
	s.byOrchestrator[id] = append(list, rec)
	if err := os.MkdirAll(s.dir, 0o755); err != nil {
		return rec, err
	}
	line, err := json.Marshal(rec)
	if err != nil {
		return rec, err
	}
	f, err := os.OpenFile(s.logPath(id), os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o644)
	if err != nil {
		return rec, err
	}
	defer f.Close()
	_, err = f.Write(append(line, '\n'))
	return rec, err
}

// List returns the recorded messages for orchestratorID in chronological order.
func (s *MessageStore) List(orchestratorID string) []MessageRecord {
	id, err := safeOrchestratorID(orchestratorID)
	if err != nil {
		return []MessageRecord{}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	list, err := s.loadLocked(id)
	if err != nil || len(list) == 0 {
		return []MessageRecord{}
	}
	out := make([]MessageRecord, len(list))
	copy(out, list)
	return out
}

// Forget drops an orchestrator's cached log from memory. The file on disk stays.
func (s *MessageStore) Forget(orchestratorID string) {
	s.mu.Lock()
	delete(s.byOrchestrator, strings.TrimSpace(orchestratorID))
	s.mu.Unlock()
}
