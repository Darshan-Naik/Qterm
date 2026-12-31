package control

import (
	"strings"
	"testing"
)

func TestManagingTheAppIsForTheUsersSessionsAndBots(t *testing.T) {
	h := newRoleHost()
	for _, tool := range manageToolList {
		got, err := RunTool(h, tool.Name, "user", nil)
		if err != nil || got != tool.Name {
			t.Fatalf("%s ran %v, %v", tool.Name, got, err)
		}
		for _, role := range []Role{RoleWorker, RoleLead, RoleMember} {
			if Visible(Caller{Role: role, InChat: true}, tool.Name, ToolOpts{}) {
				t.Fatalf("a %s sees %s", role, tool.Name)
			}
		}
		if sees := Visible(Caller{Role: RoleBot}, tool.Name, ToolOpts{}); sees != (tool.Name != archiveSession) {
			t.Fatalf("a bot sees %s: %v", tool.Name, sees)
		}
	}
}

func testSettings(written *[]string) []Setting {
	write := func(key string) func(any) error {
		return func(any) error { *written = append(*written, key); return nil }
	}
	return []Setting{
		{Key: "glow", Name: "Glow", Read: func() any { return true }, Write: write("glow")},
		{Key: "theme", Name: "Theme", Kind: SettingChoice, Choices: []string{"dark", "light"}, Labels: map[string]string{"dark": "Dark"},
			Read: func() any { return "dark" }, Write: write("theme")},
		{Key: "size", Name: "Size", Kind: SettingNumber, Min: 10, Max: 24, Asks: true, Read: func() any { return 12.0 }, Write: write("size")},
		{Key: "told", Name: "Told", Kind: SettingText, Asks: true, Read: func() any { return "" }, Write: write("told"),
			Refuse: func(v any) string {
				if v == "no" {
					return "Not that."
				}
				return ""
			}},
	}
}

func TestPlanChangesRefusesAnyBadOne(t *testing.T) {
	var written []string
	for _, bad := range []struct {
		wanted map[string]any
		say    string
	}{
		{nil, "at least one"},
		{map[string]any{"glow": true, "nope": 1.0}, `No setting "nope"`},
		{map[string]any{"glow": "yes"}, "true or false"},
		{map[string]any{"theme": "pink"}, "one of: dark, light"},
		{map[string]any{"size": 9.0}, "from 10 to 24"},
		{map[string]any{"size": 12.5}, "whole number"},
		{map[string]any{"told": 3.0}, "is text"},
		{map[string]any{"told": "no"}, "Not that."},
	} {
		if _, err := PlanChanges(testSettings(&written), bad.wanted); err == nil || !strings.Contains(err.Error(), bad.say) {
			t.Fatalf("%v: %v, want %q", bad.wanted, err, bad.say)
		}
	}
	if len(written) != 0 {
		t.Fatalf("wrote %v", written)
	}
}

func TestOnlyWhatChangesIsAsked(t *testing.T) {
	var written []string
	changes, err := PlanChanges(testSettings(&written), map[string]any{"told": "hi", "size": 12.0, "theme": "light"})
	if err != nil || len(changes) != 3 || changes[0].Setting.Key != "theme" {
		t.Fatalf("changes = %+v, %v", changes, err)
	}
	asked := Asked(changes)
	if len(asked) != 1 || asked[0].Setting.Key != "told" {
		t.Fatalf("asked = %+v", asked)
	}
}

func TestSettingInWords(t *testing.T) {
	theme := testSettings(new([]string))[1]
	for value, want := range map[any]string{true: "On", false: "Off", "dark": "Dark", "light": "light", 12.0: "12"} {
		if got := theme.InWords(value); got != want {
			t.Fatalf("%v = %q, want %q", value, got, want)
		}
	}
}

func TestFormerNamesStillWork(t *testing.T) {
	given := map[string]any{"id": "p1", "name": "New"}
	if tool, args := currentTool("rename_project", given); tool != "update_project" || args["projectId"] != "p1" || args["name"] != "New" {
		t.Fatalf("rename_project is %s %v", tool, args)
	}
	if given["id"] != "p1" {
		t.Fatal("the call's own arguments changed")
	}
	tool, args := currentTool("set_theme", map[string]any{"theme": "light"})
	if changes, _ := args["changes"].(map[string]any); tool != "update_settings" || changes["theme"] != "light" {
		t.Fatalf("set_theme is %s %v", tool, args)
	}
	if tool, args := currentTool("automations_delete", map[string]any{"automationId": "a"}); tool != "delete_schedule" || args["scheduleId"] != "a" {
		t.Fatalf("automations_delete is %s %v", tool, args)
	}
}
