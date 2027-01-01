package acp

import (
	"os"
	"time"

	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
)

// LoadChatHistory is the conversation so far, replayed by an agent started
// for the question and stopped once it has answered. Empty where the agent
// can't load one.
func (p *provider) LoadChatHistory(cwd, resumeID string) ([]chat.Item, error) {
	bin, ok := p.resolveBin()
	if !ok || resumeID == "" {
		return nil, nil
	}
	replay := newItemLog()
	tl := newTimeline(replay.put, true, "acp-history-"+shortID(6))

	exited := make(chan struct{})
	ready := make(chan struct{})
	var rpc *jsonRPC
	rpc = openJSONRPC(bin, p.agent.Args, cwd, os.Environ(), p.agent.Env, rpcHandlers{
		onNotification: func(method string, params jsonValue) {
			if method != "session/update" {
				return
			}
			update := asRecord(params["update"])
			// A sub-agent's call relayed onto this conversation isn't its step.
			if p.agent.Subagents != nil && isRelayedCall(asString(update["toolCallId"]), resumeID) {
				return
			}
			tl.apply(update)
		},
		onRequest: func(id any, method string, _ jsonValue) {
			<-ready
			rpc.reject(id, "Not supported here: "+method)
		},
		onExit: func(string) { close(exited) },
	})
	close(ready)
	defer rpc.close()

	loaded := make(chan bool, 1)
	go func() {
		init, err := rpc.request("initialize", initializeParams())
		if err != nil || asRecord(init["agentCapabilities"])["loadSession"] != true {
			loaded <- false
			return
		}
		_, err = rpc.request("session/load", map[string]any{
			"sessionId": resumeID, "cwd": cwd, "mcpServers": []any{},
		})
		loaded <- err == nil
	}()
	select {
	case ok := <-loaded:
		if !ok {
			return nil, nil
		}
	case <-exited:
		return nil, nil
	case <-time.After(historyTimeout * time.Millisecond):
		return nil, nil
	}
	tl.endTurn()
	items := replay.all()
	for i := range items {
		// A replayed call that never reported an end isn't still running: the
		// conversation it belonged to is over.
		if items[i].Kind == "tool" && items[i].Status == "running" {
			items[i].Status = "done"
			items[i].Streaming = false
		}
	}
	return items, nil
}

func initializeParams() map[string]any {
	return map[string]any{
		"protocolVersion": protocolVersion,
		"clientCapabilities": map[string]any{
			"fs":       map[string]any{"readTextFile": false, "writeTextFile": false},
			"terminal": false,
		},
		"clientInfo": map[string]any{"name": "qterm", "title": "Qterm", "version": core.PluginVersion()},
	}
}
