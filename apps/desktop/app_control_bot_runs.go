package main

import (
	"qterm/internal/agentpick"
	"qterm/internal/control"
	"qterm/internal/project"
)

// What a bot starts in a project, and who holds it. The deciding is in
// app_bot_runs.go; these check what the caller may ask for.

func (h *controlHost) BotStartSession(caller string, args map[string]any) (any, error) {
	bot, err := callerBot(h.app.store.Get(), h.caller(caller), "")
	if err != nil {
		return nil, err
	}
	name, prompt := argString(args, "name"), argString(args, "prompt")
	if name == "" || prompt == "" {
		return nil, control.Fail("Need a name, and a prompt with the whole task.")
	}
	if argString(args, "projectId") == "" && argString(args, "path") == "" {
		return nil, control.Fail("Name a project. Work about none is a job (bot_dispatch).")
	}
	from, _ := h.app.sessionMeta(caller)
	place, err := h.spawnPlace(from, map[string]any{"projectId": args["projectId"], "path": args["path"]})
	if err != nil {
		return nil, err
	}
	if place.projectID == project.HomeID {
		return nil, control.Fail("Name a project. Work about none is a job (bot_dispatch).")
	}
	if err := h.refuseIfCrowded(place.projectID); err != nil {
		return nil, err
	}
	team := argBool(args, "team", false)
	fits := h.app.canWorkUnattended
	if team {
		fits = h.app.canJoinTeam
	}
	pick, err := agentpick.Resolve(askedAgent(args), agentpick.Pick{AdapterID: bot.AdapterID}, h.app.workAgents(fits))
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	if problem := h.app.agentProblem(pick.AdapterID); problem != "" {
		return nil, control.Fail(agentName(pick.AdapterID) + " can't take work right now: " + problem + ". Pick another agent (list_agents).")
	}
	if branch := argString(args, "branch"); branch != "" {
		if place, err = h.app.checkoutOf(caller, place.projectID, branch); err != nil {
			return nil, err
		}
	}
	readOnly := argBool(args, "readOnly", true)
	run, err := h.app.startBotRun(botRunInput{
		Bot: bot, Place: place, Name: name, Prompt: prompt, Pick: pick, Team: team, ReadOnly: readOnly,
	})
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	return map[string]any{
		"ok": true, "sessionId": run.ID, "link": sessionLink(run.ID, name), "projectId": place.projectID, "cwd": run.Cwd,
		"readOnlyForUser": readOnly,
		"next":            "Tell the user in one line and end your turn. News of it arrives as a message; do not wait for it or check on it.",
	}, nil
}

func (h *controlHost) BotSetAccess(caller string, args map[string]any) (any, error) {
	bot, err := callerBot(h.app.store.Get(), h.caller(caller), "")
	if err != nil {
		return nil, err
	}
	readOnly, ok := args["readOnly"].(bool)
	if !ok {
		return nil, control.Fail("readOnly has to be true or false.")
	}
	run, _, err := h.app.botRunOf(argString(args, "sessionId"))
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	if run.BotRun.BotID != bot.ID {
		return nil, control.Fail("You did not start that one. bot_sessions lists yours.")
	}
	if err := h.app.holdBotRun(run, readOnly); err != nil {
		return nil, control.Fail(err.Error())
	}
	return map[string]any{"ok": true, "sessions": h.followedSessions(bot.ID)}, nil
}

func (h *controlHost) BotEndSessions(caller string, args map[string]any) (any, error) {
	bot, err := callerBot(h.app.store.Get(), h.caller(caller), "")
	if err != nil {
		return nil, err
	}
	ids := argStrings(args, "sessionIds")
	if len(ids) == 0 {
		return nil, control.Fail("sessionIds has to list at least one session.")
	}
	n, err := h.app.endBotSessions(bot, ids, argBool(args, "userAsked", false))
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	return map[string]any{"ok": true, "ended": n}, nil
}
