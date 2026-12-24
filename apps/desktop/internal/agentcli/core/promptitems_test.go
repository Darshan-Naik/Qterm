package core

import (
	"reflect"
	"testing"
)

func TestPromptItemsFrom(t *testing.T) {
	got := PromptItemsFrom([]ToolItem{
		{Name: "review", Kind: ToolKindSkill, Enabled: true, Description: "Reviews"},
		{Name: "review", Kind: ToolKindSkill, Enabled: true, Description: "A second copy"},
		{Name: "off", Kind: ToolKindSkill},
		{Name: "figma", Kind: ToolKindPlugin, Enabled: true,
			Skills:     []ToolPart{{Name: "use", Description: "Draws"}},
			MCPServers: []ToolPart{{Name: "figma"}}},
		{Name: "catalog", Kind: ToolKindPlugin, Enabled: true, Available: true, Skills: []ToolPart{{Name: "x"}}},
		{Name: "linear", Kind: ToolKindMCP, Enabled: true},
		{Name: PluginName, Kind: ToolKindMCP, Enabled: true, System: true},
	})
	wantCommands := []ChatCommand{{Name: "figma:use", Description: "Draws"}, {Name: "review", Description: "Reviews"}}
	if !reflect.DeepEqual(got.Commands, wantCommands) {
		t.Errorf("commands = %+v, want %+v", got.Commands, wantCommands)
	}
	if want := []ToolPart{{Name: "figma"}, {Name: "linear"}}; !reflect.DeepEqual(got.Servers, want) {
		t.Errorf("servers = %+v, want %+v", got.Servers, want)
	}
}
