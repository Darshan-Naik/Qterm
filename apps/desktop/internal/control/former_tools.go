package control

import "maps"

// formerTool is what a tool was called before, and how its arguments read now.
type formerTool struct {
	now  string
	args func(map[string]any) map[string]any
}

// renamedArg is the arguments with one under its new name.
func renamedArg(was, now string) func(map[string]any) map[string]any {
	return func(args map[string]any) map[string]any {
		if v, ok := args[was]; ok {
			args[now] = v
			delete(args, was)
		}
		return args
	}
}

var (
	scheduleArgs = renamedArg("automationId", "scheduleId")
	projectArgs  = renamedArg("id", "projectId")
)

// formerTools are the names tools had once. A session that began under them may
// still use one; none is listed.
var formerTools = map[string]formerTool{
	// Schedules were called automations.
	"automations_list":    {"list_schedules", scheduleArgs},
	"automations_create":  {"create_schedule", scheduleArgs},
	"automations_update":  {"update_schedule", scheduleArgs},
	"automations_delete":  {"delete_schedule", scheduleArgs},
	"automations_run_now": {"run_schedule", scheduleArgs},
	"automations_cancel":  {"cancel_schedule_run", scheduleArgs},

	"create_project": {"add_project", nil},
	"rename_project": {"update_project", projectArgs},
	"delete_project": {"remove_project", projectArgs},
	"get_theme":      {"read_settings", nil},
	"set_theme": {"update_settings", func(args map[string]any) map[string]any {
		return map[string]any{"changes": map[string]any{"theme": args["theme"]}}
	}},
}

// currentTool is what a call to a tool's former name asks for today.
func currentTool(tool string, args map[string]any) (string, map[string]any) {
	was, ok := formerTools[tool]
	if !ok {
		return tool, args
	}
	if was.args != nil {
		args = was.args(maps.Clone(args))
	}
	return was.now, args
}
