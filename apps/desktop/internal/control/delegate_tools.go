package control

// Handing work to another agent and being told how it went.

// agentProperties is how any tool that takes an agent describes the choice.
func agentProperties(more map[string]any) map[string]any {
	props := map[string]any{
		"agent":  map[string]any{"type": "string", "description": "Agent to use, from list_agents (e.g. \"claude\", \"codex\"). Omit for the default."},
		"model":  map[string]any{"type": "string", "description": "Model to run it on, by id or name, from list_agents. Omit for the default."},
		"effort": map[string]any{"type": "string", "description": "Reasoning effort, one the model offers. Omit for the default."},
	}
	for name, p := range more {
		props[name] = p
	}
	return props
}

// delegateTools are not for a team, which hands work out by hiring, where its
// lead can see it, nor for a bot, which has jobs for that.
var delegateTools = map[string]bool{
	"delegate_task": true,
	"reassign_task": true,
}

// becomeOrchestrator is only for a chat of the user's own: a team runs in the
// chat view, and a session on a team or a bot's answers to someone already.
const becomeOrchestrator = "become_orchestrator"

func delegationTools() []Tool {
	return []Tool{
		{
			Name:        "list_agents",
			Description: "List the agents on this machine you can give work to (delegate_task, team_hire, spawn_session, create_schedule), with the models and effort levels each offers, and whether it can take work right now (problem says why not: usage limit reached, not signed in). usage is how much of each of its plan limits is left and when it resets, your own agent included: look before handing out long or many pieces of work, and give them to one with room. Extra usage is what the user pays for once the plan is spent. No usage means it is not known, not that there is no limit. Also the answer when the user asks how much usage is left.",
			InputSchema: map[string]any{"type": "object", "properties": map[string]any{}},
		},
		{
			Name:        "delegate_task",
			Description: "Hand a piece of work to another agent and get its result back. It runs as a session of its own, on any agent and model you choose, and the user sees it live in this conversation. Use it for a second opinion from a different model, for independent work to run alongside yours, or when the user names an agent or model for something (an \"@agent:\" tag names one). It starts knowing only what task says: give it the goal, what you already know, the files that matter, and what to report back. Returns at once with a taskId. Do not wait, poll or read it to check: when it is done its result arrives here as a message, and wakes you if you have stopped. Carry on with other work, or end your turn. For a follow-up use send_prompt with the taskId; interrupt_session stops it. For something your own built-in helpers do on your own model, prefer those.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"task"},
				"properties": agentProperties(map[string]any{
					"task":      map[string]any{"type": "string", "description": "The whole task, standing on its own."},
					"title":     map[string]any{"type": "string", "description": "A few words naming the work, shown to the user."},
					"branch":    map[string]any{"type": "string", "description": "Give it a git worktree of its own on this branch (made if needed), so its edits stay apart from yours. Omit to work in the same checkout, which is fine for reading and reviewing."},
					"projectId": map[string]any{"type": "string", "description": "Project to work in (see list_projects). Defaults to your own."},
				}),
			},
		},
		{
			Name:        becomeOrchestrator,
			Description: "Turn this session into an orchestrator: you become the lead of a team you hire, keeping this conversation, and stop doing the work yourself. Use it when the user asks for a team, or when what they asked for is several substantial pieces that need coordinating as they go. For one or two pieces of work you want back, delegate_task is simpler. It takes effect when this turn ends, so end your turn straight after; you are then prompted to start hiring. The user may be asked first.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"title", "brief"},
				"properties": map[string]any{
					"title": map[string]any{"type": "string", "description": "What the work is, in a few words."},
					"brief": map[string]any{"type": "string", "description": "The goal and what is known so far, for the team: they cannot see this conversation, so it has to stand on its own."},
					"gated": map[string]any{"type": "boolean", "description": "True to have the team stop for the user's approval before anything irreversible. Defaults to false."},
				},
			},
		},
		{
			Name:        "reassign_task",
			Description: "Put a different agent on a task you delegated, keeping its conversation so far. Use it when the one it is on reached its usage limit, is not signed in, or is not getting anywhere.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"taskId", "agent"},
				"properties": agentProperties(map[string]any{
					"taskId": map[string]any{"type": "string", "description": "The task, as delegate_task returned it."},
					"prompt": map[string]any{"type": "string", "description": "What to tell the new agent. Defaults to carrying on and finishing."},
				}),
			},
		},
	}
}
