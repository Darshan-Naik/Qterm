package codex

import (
	"context"

	"qterm/internal/agentcli/cli/acp"
	"qterm/internal/agentcli/core"
)

// noPlanLogin is the server refusing to say for want of a login with a plan.
// Anything else that goes wrong is a failure to ask.
const noPlanLogin = -32600

// ReadRateLimits asks the CLI's app-server how much of the account's plan is
// used: the same numbers its `/status` shows, with the CLI's own login and no
// model turn. An account with no plan to report on has none. env names the
// account, where it isn't the CLI's own.
func ReadRateLimits(ctx context.Context, bin string, env core.EnvChange) (map[string]any, error) {
	rpc := openRPC(bin, core.UserHomeDir(), "", env, acp.RPCHandlers{})
	defer rpc.Close()
	defer context.AfterFunc(ctx, rpc.Close)()
	if err := handshake(rpc); err != nil {
		return nil, err
	}
	result, err := rpc.Request("account/rateLimits/read", nil)
	if code, _ := acp.RPCErrorCode(err); code == noPlanLogin {
		return nil, nil
	}
	limits, _ := result["rateLimits"].(map[string]any)
	return limits, err
}
