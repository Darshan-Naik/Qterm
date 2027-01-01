package claude

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"os"
	"os/exec"

	"qterm/internal/agentcli/core"
)

// ReadPlanUsage asks the CLI how much of the account's plan is used, as data.
// It is started only for that question: nothing is said, nothing is saved,
// and none of the user's MCP servers come up. A CLI too old to answer is an
// error. env names the account, where it isn't the CLI's own.
func ReadPlanUsage(ctx context.Context, bin string, env core.EnvChange) (map[string]any, error) {
	ctx, cancel := context.WithCancel(ctx)
	cmd := exec.CommandContext(ctx, bin,
		"--output-format", "stream-json", "--verbose", "--input-format", "stream-json",
		"--no-session-persistence", "--strict-mcp-config")
	cmd.Dir = core.UserHomeDir()
	cmd.Env = env.Apply(os.Environ())
	stdin, err := cmd.StdinPipe()
	if err != nil {
		cancel()
		return nil, err
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		cancel()
		return nil, err
	}
	if err := cmd.Start(); err != nil {
		cancel()
		return nil, err
	}
	defer func() {
		cancel()
		_ = cmd.Wait()
	}()

	const asked = "usage"
	ask := json.NewEncoder(stdin)
	for _, request := range []jsonObj{
		{"type": "control_request", "request_id": "init", "request": jsonObj{"subtype": "initialize"}},
		// The limits only: what used them takes a scan of a week's transcripts.
		{"type": "control_request", "request_id": asked, "request": jsonObj{"subtype": "get_usage", "skip_behaviors": true}},
	} {
		if err := ask.Encode(request); err != nil {
			return nil, err
		}
	}
	lines := bufio.NewReader(stdout)
	for {
		line, err := lines.ReadBytes('\n')
		var msg jsonObj
		if json.Unmarshal(line, &msg) == nil && str(msg["type"]) == "control_response" {
			if answer := rec(msg["response"]); str(answer["request_id"]) == asked {
				if str(answer["subtype"]) == "error" {
					return nil, errors.New(str(answer["error"]))
				}
				return rec(answer["response"]), nil
			}
		}
		if err != nil {
			return nil, errors.New("The agent stopped before it answered.")
		}
	}
}
