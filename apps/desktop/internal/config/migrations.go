package config

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"os"
	"path/filepath"
	"reflect"
	"strings"

	"qterm/internal/fsx"
)

// Bringing what an older version saved up to date, before anything reads it.
//
// A list of steps in the order they shipped. The config carries how many it has
// been through (dataVersion), so an install however old runs only the ones it is
// missing, once each. Add to the end; never edit, reorder or remove one that
// shipped: someone may still update from before it.

type migration struct {
	// For the log.
	name string
	// run changes the document in place. It sees data as it was when the step
	// was written, so it takes nothing about its shape for granted and uses none
	// of the app's types or helpers, which move on. dir is the app's data
	// folder, for what is saved beside the config.
	run func(doc map[string]any, dir string) error
}

var migrations = []migration{
	{name: "automations are schedules", run: automationsAreSchedules},
	{name: "an extension's activity art is picked", run: extensionActivityIsPicked},
	{name: "bots' workers run in their bot's folder", run: workersRunInBotFolder},
	{name: "bots sleep whenever idle", run: botsSleepWhenIdle},
}

// CarryConversation files an agent's conversation under another folder, false
// when it can't be. Set by the app: the agents build on this package.
var CarryConversation func(adapterID, from, to, conversationID string) bool

// workersRunInBotFolder moves the sessions of the jobs on record, and of the ones
// put away, with what was said in them. The job still says what it is about.
func workersRunInBotFolder(doc map[string]any, dir string) error {
	bots := map[string]bool{}
	for _, b := range objects(doc["bots"]) {
		if id, _ := b["id"].(string); id != "" {
			bots[id] = true
		}
	}
	sessions := map[any]map[string]any{}
	for _, s := range objects(doc["sessions"]) {
		sessions[s["id"]] = s
	}
	move := func(job, session map[string]any) error {
		botID, _ := job["botId"].(string)
		if session == nil || !bots[botID] {
			return nil
		}
		work := filepath.Join(dir, "bots", botID, "work")
		if err := os.MkdirAll(work, 0o755); err != nil {
			return err
		}
		from, _ := session["cwd"].(string)
		adapter, _ := session["adapterId"].(string)
		if adapter == "" {
			adapter, _ = session["agentCli"].(string)
		}
		conversation, _ := session["agentSessionId"].(string)
		// Left where it was if its agent can't find it elsewhere: better there than
		// without what was said in it.
		if conversation == "" || CarryConversation != nil && CarryConversation(adapter, from, work, conversation) {
			session["cwd"] = work
		}
		session["projectId"] = ""
		return nil
	}
	for _, job := range objects(doc["botJobs"]) {
		if err := move(job, sessions[job["sessionId"]]); err != nil {
			return err
		}
	}
	for _, job := range objects(doc["archivedBotJobs"]) {
		session, _ := job["session"].(map[string]any)
		if err := move(job, session); err != nil {
			return err
		}
	}
	return nil
}

func botsSleepWhenIdle(doc map[string]any, _ string) error {
	for _, b := range objects(doc["bots"]) {
		delete(b, "lastPromptAt")
	}
	return nil
}

func automationsAreSchedules(doc map[string]any, dir string) error {
	old, ok := doc["automations"].([]any)
	if !ok && doc["automations"] != nil {
		return errors.New("automations is not a list")
	}
	list, _ := doc["schedules"].([]any)
	known := map[any]bool{}
	for _, s := range objects(list) {
		known[s["id"]] = true
	}
	for _, a := range objects(old) {
		if known[a["id"]] {
			continue
		}
		renameKey(a, "schedule", "timing")
		list = append(list, a)
	}
	delete(doc, "automations")
	if len(list) > 0 {
		doc["schedules"] = list
	}

	sessions := objects(doc["sessions"])
	for _, job := range objects(doc["archivedBotJobs"]) {
		if s, ok := job["session"].(map[string]any); ok {
			sessions = append(sessions, s)
		}
	}
	for _, s := range sessions {
		if s["createdBy"] == "automation" {
			s["createdBy"] = "schedule"
		}
	}
	if keys, ok := doc["keybindings"].(map[string]any); ok {
		renameKey(keys, "newAutomation", "newSchedule")
	}

	const oldTab, newTab = "qterm-automation:", "qterm-schedule:"
	if doc["layouts"] != nil {
		doc["layouts"] = mapStrings(doc["layouts"], func(s string) string {
			if id, ok := strings.CutPrefix(s, oldTab); ok {
				return newTab + id
			}
			return s
		})
	}
	// The tabs carried over the restart that installed this very update. Not
	// worth failing for: without them the window starts on its saved layout.
	note := filepath.Join(dir, "relaunch.json")
	if data, err := os.ReadFile(note); err == nil && bytes.Contains(data, []byte(`"`+oldTab)) {
		_ = fsx.WriteFileAtomic(note, bytes.ReplaceAll(data, []byte(`"`+oldTab), []byte(`"`+newTab)), 0o600)
	}
	return nil
}

// extensionActivityIsPicked keeps the look of someone whose extension drew the
// activity orbs just by being on, now that its art is a choice.
func extensionActivityIsPicked(doc map[string]any, dir string) error {
	for _, ext := range objects(doc["appExtensions"]) {
		id, _ := ext["id"].(string)
		if on, _ := ext["enabled"].(bool); !on || id == "" {
			continue
		}
		folder := filepath.Join(dir, "app-extensions", id)
		source, _ := ext["source"].(map[string]any)
		location, _ := source["location"].(string)
		switch source["kind"] {
		case "link":
			folder = location
		case "builtin":
			folder = filepath.Join(dir, "app-extension-builtins", location)
		}
		data, err := os.ReadFile(filepath.Join(folder, "qterm-extension.json"))
		if err != nil {
			continue
		}
		var manifest struct {
			Contributes struct {
				Orbs map[string]any `json:"orbs"`
			} `json:"contributes"`
		}
		if json.Unmarshal(data, &manifest) == nil && len(manifest.Contributes.Orbs) > 0 {
			doc["activityStyle"] = "extension:" + id
			return nil
		}
	}
	return nil
}

// MigrateSaved brings what is in the data folder up to date. For the start of a
// launch, before anything there is read.
func MigrateSaved(dir string) {
	path := filepath.Join(dir, fileName)
	data, err := os.ReadFile(path)
	if err != nil {
		return
	}
	if moved, _ := migrate(data, path, migrations); !bytes.Equal(moved, data) {
		if err := fsx.WriteFileAtomic(path, moved, 0o644); err != nil {
			println("config: migrated data not saved:", err.Error())
		}
	}
}

// migrate brings a saved config up to date. The file as it was is kept beside it
// first. A step that fails leaves the data as the one before it did, and is
// tried again next launch with those after it. left holds what this version
// can't read of the result: the old keys of a failed step, or a newer app's.
func migrate(data []byte, path string, steps []migration) (out []byte, left map[string]json.RawMessage) {
	doc, err := decodeDoc(data)
	if err != nil {
		return data, nil // Load says what is wrong with it.
	}
	version := savedVersion(doc)
	if version < len(steps) {
		if err := fsx.WriteFileAtomic(copyPath(path), data, 0o600); err != nil {
			println("config: no copy kept before the migrations:", err.Error())
		}
		for ; version < len(steps); version++ {
			next, err := decodeDoc(data)
			if err == nil {
				err = runStep(steps[version], next, filepath.Dir(path))
			}
			if err == nil {
				next["dataVersion"] = version + 1
				var moved []byte
				if moved, err = json.Marshal(next); err == nil {
					data, doc = moved, next
				}
			}
			if err != nil {
				println("config: migration failed:", steps[version].name+":", err.Error())
				break
			}
		}
	}
	if version != len(steps) {
		left = unreadKeys(data)
	}
	return data, left
}

func runStep(m migration, doc map[string]any, dir string) (err error) {
	defer func() {
		if r := recover(); r != nil {
			err = fmt.Errorf("%v", r)
		}
	}()
	return m.run(doc, dir)
}

func copyPath(path string) string {
	return strings.TrimSuffix(path, ".json") + ".before-migration.json"
}

func savedVersion(doc map[string]any) int {
	n, ok := doc["dataVersion"].(json.Number)
	if !ok {
		return 0
	}
	v, err := n.Int64()
	if err != nil || v < 0 {
		return 0
	}
	return int(v)
}

// decodeDoc keeps numbers as written.
func decodeDoc(data []byte) (map[string]any, error) {
	dec := json.NewDecoder(bytes.NewReader(data))
	dec.UseNumber()
	var doc map[string]any
	if err := dec.Decode(&doc); err != nil {
		return nil, err
	}
	if doc == nil {
		return nil, errors.New("not an object")
	}
	return doc, nil
}

// unreadKeys are the top-level keys AppConfig has no field for.
func unreadKeys(data []byte) map[string]json.RawMessage {
	var all map[string]json.RawMessage
	if json.Unmarshal(data, &all) != nil {
		return nil
	}
	t := reflect.TypeFor[AppConfig]()
	for i := range t.NumField() {
		name, _, _ := strings.Cut(t.Field(i).Tag.Get("json"), ",")
		delete(all, name)
	}
	return all
}

// withLeft puts what couldn't be read back into what is saved.
func withLeft(data []byte, left map[string]json.RawMessage) ([]byte, error) {
	var all map[string]json.RawMessage
	if err := json.Unmarshal(data, &all); err != nil {
		return nil, err
	}
	maps.Copy(all, left)
	return json.MarshalIndent(all, "", "  ")
}

func objects(list any) []map[string]any {
	items, _ := list.([]any)
	out := make([]map[string]any, 0, len(items))
	for _, item := range items {
		if o, ok := item.(map[string]any); ok {
			out = append(out, o)
		}
	}
	return out
}

// renameKey moves a value to its new name, unless something is there already.
func renameKey(o map[string]any, from, to string) {
	v, ok := o[from]
	if !ok {
		return
	}
	if _, taken := o[to]; !taken {
		o[to] = v
	}
	delete(o, from)
}

// mapStrings changes every string in a value, keys excepted.
func mapStrings(v any, change func(string) string) any {
	switch v := v.(type) {
	case string:
		return change(v)
	case []any:
		for i := range v {
			v[i] = mapStrings(v[i], change)
		}
	case map[string]any:
		for k := range v {
			v[k] = mapStrings(v[k], change)
		}
	}
	return v
}
