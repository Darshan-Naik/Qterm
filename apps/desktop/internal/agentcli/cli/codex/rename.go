package codex

import (
	"context"
	"errors"
	"time"

	"qterm/internal/agentcli/cli/acp"
	"qterm/internal/agentcli/core"
)

const renameTimeout = 20 * time.Second

// RenameSession implements core.SessionRenamer. The CLI's own server does it,
// which keeps its index and databases in step.
func (adapter) RenameSession(_, sessionID, name string) error {
	if m := rolloutIDRe.FindString(sessionID); m == "" || m != sessionID {
		return errors.New("invalid session id")
	}
	bin, ok := resolveBin()
	if !ok {
		return errors.New(errNotInstalled)
	}
	rpc := openRPC(bin, core.UserHomeDir(), "", core.EnvChange{}, acp.RPCHandlers{})
	defer rpc.Close()
	ctx, cancel := context.WithTimeout(context.Background(), renameTimeout)
	defer cancel()
	defer context.AfterFunc(ctx, rpc.Close)()
	return nameThread(rpc, sessionID, name)
}

func nameThread(rpc rpcClient, threadID, name string) error {
	if err := handshake(rpc); err != nil {
		return err
	}
	_, err := rpc.Request("thread/name/set", map[string]any{"threadId": threadID, "name": name})
	return err
}
