package agy

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"

	"qterm/internal/agentcli/cli/acp"
)

// This CLI's sub-agents (`invoke_subagent`). The call ends as soon as the
// child starts and names nothing else. What the CLI does do is record each
// child at <brain>/<parent>/.system_generated/subagents/<child>.json the
// moment it starts, load the child on the same connection when asked, and
// have the child report with a `send_message` call to its parent.

var (
	launchRE = regexp.MustCompile(`\b(invoke_subagent|start_subagent)\b`)
	reportRE = regexp.MustCompile(`\bsend_message\b`)
)

const (
	// How long a launch waits for its child's record, and how often it looks.
	findChildFor   = 30 * time.Second
	findChildEvery = 500 * time.Millisecond
	// A record written this long before the launch was seen is an older child's.
	childClockSlack = 10 * time.Second
)

type subagents struct{}

func callNamed(re *regexp.Regexp, call map[string]any) bool {
	title, _ := call["title"].(string)
	name, _ := call["name"].(string)
	return re.MatchString(title) || re.MatchString(name)
}

func (subagents) IsLaunch(call map[string]any) bool { return callNamed(launchRE, call) }

func (subagents) FindChild(ctx context.Context, parentID string, launch map[string]any, claimed func(string) bool) (acp.Child, bool) {
	if !safeConversationID.MatchString(parentID) {
		return acp.Child{}, false
	}
	role, _ := asMap(launch["rawInput"])["Role"].(string)
	since := time.Now().Add(-childClockSlack)
	dir := filepath.Join(agyBrainDir(), parentID, ".system_generated", "subagents")
	ctx, cancel := context.WithTimeout(ctx, findChildFor)
	defer cancel()
	tick := time.NewTicker(findChildEvery)
	defer tick.Stop()
	for {
		if child, ok := matchChild(readChildRecords(dir, since), role, claimed); ok {
			return child, true
		}
		select {
		case <-ctx.Done():
			return acp.Child{}, false
		case <-tick.C:
		}
	}
}

func (subagents) ReportOf(call map[string]any, parentID string) (string, bool) {
	if !callNamed(reportRE, call) {
		return "", false
	}
	input := asMap(call["rawInput"])
	if to, _ := input["Recipient"].(string); to != "" && !strings.EqualFold(to, parentID) {
		return "", false
	}
	message, _ := input["Message"].(string)
	return message, true
}

type childRecord struct {
	id       string
	role     string
	typeName string
	born     time.Time
}

// readChildRecords is the children recorded since a time, oldest first.
func readChildRecords(dir string, since time.Time) []childRecord {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil
	}
	var out []childRecord
	for _, e := range entries {
		id, isRecord := strings.CutSuffix(e.Name(), ".json")
		info, err := e.Info()
		if !isRecord || err != nil || fileBirth(info).Before(since) {
			continue
		}
		raw, err := os.ReadFile(filepath.Join(dir, e.Name()))
		var rec struct {
			ConversationID string `json:"conversationId"`
			Descriptor     struct {
				Role     string `json:"role"`
				TypeName string `json:"typeName"`
			} `json:"subagentDescriptor"`
		}
		// Still being written: read on the next look.
		if err != nil || json.Unmarshal(raw, &rec) != nil {
			continue
		}
		if rec.ConversationID != "" {
			id = rec.ConversationID
		}
		out = append(out, childRecord{id: id, role: rec.Descriptor.Role, typeName: rec.Descriptor.TypeName, born: fileBirth(info)})
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].born.Before(out[j].born) })
	return out
}

// matchChild is the child a launch named, else the only new one.
func matchChild(records []childRecord, role string, claimed func(string) bool) (acp.Child, bool) {
	var fresh []childRecord
	for _, r := range records {
		if !claimed(r.id) {
			fresh = append(fresh, r)
		}
	}
	found := childRecord{}
	for _, r := range fresh {
		if role != "" && r.role == role {
			found = r
			break
		}
	}
	if found.id == "" {
		if len(fresh) != 1 {
			return acp.Child{}, false
		}
		found = fresh[0]
	}
	child := acp.Child{SessionID: found.id, Label: found.role}
	if child.Label == "" {
		child.Label = role
	}
	if child.Label == "" {
		child.Label = "Sub-agent"
	}
	// `self` is a copy of the agent itself: no type worth naming.
	if found.typeName != "self" {
		child.AgentType = found.typeName
	}
	return child, true
}
