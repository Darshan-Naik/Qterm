package agy

import (
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"

	"qterm/internal/agentcli/cli/acp"
)

// The agent's sub-agents (`invoke_subagent`) over ACP. The call ends as soon
// as the child starts and names nothing else, and the agent sends no
// `subagent_update`. What it does do: record each child at
// <brain>/<parent>/.system_generated/subagents/<child>.json the moment it
// starts, take `session/load` of the child on the same connection (its steps
// and approvals then stream under its id), and have the child report with a
// `send_message` call to its parent.

var (
	subagentLaunchRE = regexp.MustCompile(`\b(invoke_subagent|start_subagent)\b`)
	subagentReportRE = regexp.MustCompile(`\bsend_message\b`)
)

const (
	// How long a launch waits for its child's record, and how often it looks.
	subagentFindFor   = 30 * time.Second
	subagentFindEvery = 500 * time.Millisecond
	// A record written this long before the launch was seen is an older child's.
	subagentClockSlack = 10 * time.Second
)

type subagentRecord struct {
	id, role, typeName string
	bornAt             time.Time
}

type agySubagents struct {
	// brainDir is where conversations keep their records.
	brainDir func() string
}

func (s agySubagents) dir(parentID string) string {
	return filepath.Join(s.brainDir(), parentID, ".system_generated", "subagents")
}

func readSubagentRecords(dir string) []subagentRecord {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil
	}
	out := make([]subagentRecord, 0, len(entries))
	for _, entry := range entries {
		name := entry.Name()
		if entry.IsDir() || !strings.HasSuffix(name, ".json") {
			continue
		}
		path := filepath.Join(dir, name)
		data, err := os.ReadFile(path)
		if err != nil {
			continue
		}
		var rec struct {
			ConversationID string `json:"conversationId"`
			Descriptor     struct {
				Role     string `json:"role"`
				TypeName string `json:"typeName"`
			} `json:"subagentDescriptor"`
		}
		// Being written: read on the next look.
		if json.Unmarshal(data, &rec) != nil {
			continue
		}
		info, err := entry.Info()
		if err != nil {
			continue
		}
		id := rec.ConversationID
		if id == "" {
			id = strings.TrimSuffix(name, ".json")
		}
		out = append(out, subagentRecord{
			id: id, role: rec.Descriptor.Role, typeName: rec.Descriptor.TypeName,
			bornAt: fileBirth(info),
		})
	}
	return out
}

func (agySubagents) IsLaunch(toolCall map[string]any) bool {
	title, _ := toolCall["title"].(string)
	name, _ := toolCall["name"].(string)
	return subagentLaunchRE.MatchString(title) || subagentLaunchRE.MatchString(name)
}

func (s agySubagents) FindChild(parentID string, launch map[string]any, claimed map[string]struct{}, stop <-chan struct{}) (acp.SubagentChild, bool) {
	if parentID == "" {
		return acp.SubagentChild{}, false
	}
	role, _ := asMap(launch["rawInput"])["Role"].(string)
	since := time.Now().Add(-subagentClockSlack)
	until := time.Now().Add(subagentFindFor)
	dir := s.dir(parentID)
	for time.Now().Before(until) {
		fresh := []subagentRecord{}
		for _, rec := range readSubagentRecords(dir) {
			if _, taken := claimed[rec.id]; taken || rec.bornAt.Before(since) {
				continue
			}
			fresh = append(fresh, rec)
		}
		sort.Slice(fresh, func(i, j int) bool { return fresh[i].bornAt.Before(fresh[j].bornAt) })
		// The child this launch named, else the only new one.
		var found *subagentRecord
		for i := range fresh {
			if role != "" && fresh[i].role == role {
				found = &fresh[i]
				break
			}
		}
		if found == nil && len(fresh) == 1 {
			found = &fresh[0]
		}
		if found != nil {
			label := found.role
			if label == "" {
				label = role
			}
			if label == "" {
				label = "Sub-agent"
			}
			child := acp.SubagentChild{SessionID: found.id, Label: label}
			// `self` is a copy of the agent itself: no type worth naming.
			if found.typeName != "" && found.typeName != "self" {
				child.AgentType = found.typeName
			}
			return child, true
		}
		select {
		case <-stop:
			return acp.SubagentChild{}, false
		case <-time.After(subagentFindEvery):
		}
	}
	return acp.SubagentChild{}, false
}

func (agySubagents) ReportOf(toolCall map[string]any, parentID string) (string, bool) {
	title, _ := toolCall["title"].(string)
	name, _ := toolCall["name"].(string)
	if !subagentReportRE.MatchString(title) && !subagentReportRE.MatchString(name) {
		return "", false
	}
	input := asMap(toolCall["rawInput"])
	recipient, _ := input["Recipient"].(string)
	if recipient != "" && !strings.EqualFold(recipient, parentID) {
		return "", false
	}
	message, _ := input["Message"].(string)
	return message, true
}
