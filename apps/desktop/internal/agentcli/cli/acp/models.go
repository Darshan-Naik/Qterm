package acp

import (
	"slices"

	"qterm/internal/agentcli/core"
)

// modelEfforts is the effort levels a model has, and the one it runs at with
// none chosen where that is known.
type modelEfforts struct {
	levels []string
	usual  string
}

// levelsIn is the levels on offer for the model those options are of; none when
// it has none.
func levelsIn(options []jsonValue) []string {
	out := []string{}
	for _, choice := range optionChoices(optionOf(options, "thought_level")) {
		if v := asString(choice["value"]); v != "" {
			out = append(out, v)
		}
	}
	return out
}

// ListModels is what can be picked, each with its own effort levels where they
// are known. Of a model not been on yet, the best guess is those of this one.
func (c *connection) ListModels() ([]core.ChatModel, error) {
	if c.agent.EffortsPerModel {
		c.learn.Do(c.learnEfforts)
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	listed := c.models
	if opt := c.configOption("model"); opt != nil {
		listed = nil
		for _, choice := range optionChoices(opt) {
			id := asString(choice["value"])
			label := asString(choice["name"])
			if label == "" {
				label = id
			}
			listed = append(listed, core.ChatModel{ID: id, Label: label, Description: asString(choice["description"])})
		}
	}
	guess := modelEfforts{
		levels: levelsIn(c.configOptions),
		usual:  asString(optionOf(c.configOptions, "thought_level")["currentValue"]),
	}
	out := []core.ChatModel{}
	for _, m := range listed {
		if m.ID == "" {
			continue
		}
		its, known := c.effortsOf[m.ID]
		if !known {
			its = guess
		}
		m.Efforts, m.DefaultEffort = slices.Clone(its.levels), its.usual
		out = append(out, m)
	}
	return out, nil
}

// learnEfforts finds each model's effort levels by trying them out in a
// conversation opened for it and never prompted, so this chat's own settings
// aren't touched. All of it is answered from memory, in milliseconds.
func (c *connection) learnEfforts() {
	opened, err := c.rpc.request("session/new", map[string]any{"cwd": c.opts.Cwd, "mcpServers": []map[string]any{}})
	if err != nil {
		return
	}
	model := optionOf(mapRecords(asArray(opened["configOptions"])), "model")
	for _, choice := range optionChoices(model) {
		value := asString(choice["value"])
		now, err := c.rpc.request("session/set_config_option", map[string]any{
			"sessionId": asString(opened["sessionId"]), "configId": asString(model["id"]), "value": value,
		})
		if err != nil {
			return
		}
		arr, ok := now["configOptions"].([]any)
		if !ok {
			continue
		}
		its := mapRecords(arr)
		// Freshly on it, so the level it is at is the model's own.
		c.setEffortsOf(value, modelEfforts{levels: levelsIn(its), usual: asString(optionOf(its, "thought_level")["currentValue"])})
	}
}

func (c *connection) setEffortsOf(model string, efforts modelEfforts) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.effortsOf == nil {
		c.effortsOf = map[string]modelEfforts{}
	}
	c.effortsOf[model] = efforts
}

// takeOptions keeps the settings as the agent now has them. Its effort levels are
// those of the model in force, so moving to another can change them.
func (c *connection) takeOptions(next any) {
	arr, ok := next.([]any)
	if !ok {
		return
	}
	c.mu.Lock()
	c.configOptions = mapRecords(arr)
	model := asString(c.configOption("model")["currentValue"])
	levels := levelsIn(c.configOptions)
	known, seen := c.effortsOf[model]
	c.mu.Unlock()
	if model == "" || (seen && slices.Equal(known.levels, levels)) {
		return
	}
	known.levels = levels
	c.setEffortsOf(model, known)
	// Not from here: this may be the reader, which the list's requests wait on.
	go func() {
		if list, err := c.ListModels(); err == nil && !c.gone() {
			core.SetChatModels(c.host, list)
		}
	}()
}
