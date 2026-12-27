package core

// MCPLogLine is one line an agent logged about a tool server's connection.
type MCPLogLine struct {
	At    int64  `json:"at,omitempty"` // unix milliseconds; 0 when the line doesn't say
	Text  string `json:"text"`
	Error bool   `json:"error,omitempty"`
}

// MCPLogKeeper is implemented by adapters whose CLI writes down how each of
// its tool servers' connections went, per folder it runs in.
type MCPLogKeeper interface {
	// MCPLogDir is where the log of one server is, whether it is there yet or
	// not. server is the agent's own name for it.
	MCPLogDir(cwd, server string) string
	// ReadMCPLog is the latest of it, oldest line first; empty when there is none.
	ReadMCPLog(cwd, server string) []MCPLogLine
}

// AsMCPLogKeeper returns the log surface when the adapter has one.
func AsMCPLogKeeper(a Adapter) (MCPLogKeeper, bool) {
	k, ok := a.(MCPLogKeeper)
	return k, ok && k != nil
}
