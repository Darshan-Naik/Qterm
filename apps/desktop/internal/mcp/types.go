package mcp

// ServerConfig describes how to start or reach an MCP server.
type ServerConfig struct {
	Type    string            `json:"type"` // stdio | http | sse
	Command string            `json:"command,omitempty"`
	Args    []string          `json:"args,omitempty"`
	Env     map[string]string `json:"env,omitempty"`
	URL     string            `json:"url,omitempty"`
	Headers map[string]string `json:"headers,omitempty"`
}

// DirectoryEntry is one server listed by the public MCP registry.
type DirectoryEntry struct {
	ID          string        `json:"id"`
	Name        string        `json:"name"`
	Title       string        `json:"title"`
	Description string        `json:"description"`
	URL         string        `json:"url,omitempty"`
	Config      *ServerConfig `json:"config"`
	Required    []string      `json:"required"`
}

// ExtensionDraft is the resolved config from an unpacked .mcpb/.dxt archive.
type ExtensionDraft struct {
	Name        string       `json:"name"`
	Title       string       `json:"title"`
	Description string       `json:"description"`
	Version     string       `json:"version,omitempty"`
	Location    string       `json:"location"`
	Config      ServerConfig `json:"config"`
	Required    []string     `json:"required"`
}

// DirectorySearchResult is returned to the frontend.
type DirectorySearchResult struct {
	OK      bool             `json:"ok"`
	Entries []DirectoryEntry `json:"entries,omitempty"`
	Error   string           `json:"error,omitempty"`
}

// ExtensionInstallResult is returned after picking a .mcpb file.
type ExtensionInstallResult struct {
	OK    bool            `json:"ok"`
	Draft *ExtensionDraft `json:"draft,omitempty"`
	Error string          `json:"error,omitempty"`
}

// Scope is where an MCP server is persisted: user | project | local.
type Scope = string

const (
	ScopeUser    Scope = "user"
	ScopeProject Scope = "project"
	ScopeLocal   Scope = "local"
)

// SaveInput is the payload for SaveServer.
type SaveInput struct {
	Name        string
	Scope       Scope
	Config      ServerConfig
	Previous    *struct {
		Name  string
		Scope Scope
	}
	ProjectPath string
	AdapterID   string
}

// LiveStatus is one MCP server’s health from an agent `mcp list` probe.
type LiveStatus string

const (
	LiveConnected LiveStatus = "connected"
	LiveNeedsAuth LiveStatus = "needs-auth"
	LiveFailed    LiveStatus = "failed"
	LiveUnknown   LiveStatus = "unknown"
)

// ServerKind classifies a listed MCP entry.
type ServerKind string

const (
	KindConnector ServerKind = "connector"
	KindPlugin    ServerKind = "plugin"
	KindServer    ServerKind = "server"
)

// ServerStatus is one row from a project-wide MCP health check.
type ServerStatus struct {
	Name        string     `json:"name"`
	AgentName   string     `json:"agentName,omitempty"`
	Kind        ServerKind `json:"kind"`
	Plugin      string     `json:"plugin,omitempty"`
	Target      string     `json:"target"`
	Status      LiveStatus `json:"status"`
	Detail      string     `json:"detail,omitempty"`
	AuthCommand string     `json:"authCommand,omitempty"`
	AuthURL     string     `json:"authUrl,omitempty"`
}

// StatusResult is returned by McpStatus / list_mcp_status.
type StatusResult struct {
	Supported bool           `json:"supported"`
	Servers   []ServerStatus `json:"servers"`
	CheckedAt *int64         `json:"checkedAt"`
	Error     string         `json:"error,omitempty"`
}

// ChatServer is one MCP server attached to a live chat session.
type ChatServer struct {
	Name     string     `json:"name"`
	Label    string     `json:"label,omitempty"`
	Status   LiveStatus `json:"status"`
	Detail   string     `json:"detail,omitempty"`
	Pending  bool       `json:"pending,omitempty"`
	Disabled bool       `json:"disabled,omitempty"`
	// The session's agent can turn it off for the session, and list its tools.
	CanToggle bool `json:"canToggle,omitempty"`
	HasTools  bool `json:"hasTools,omitempty"`
}

// ChatTool is one tool a live chat session's MCP server offers, and what
// the agent may do with it in the project: allow (no asking), ask, blocked,
// or "" when no rule names it.
type ChatTool struct {
	Name        string `json:"name"`
	Description string `json:"description,omitempty"`
	Permission  string `json:"permission,omitempty"`
}

// ReconnectResult is returned after reconnecting one chat MCP server.
type ReconnectResult struct {
	OK      bool         `json:"ok"`
	Error   string       `json:"error,omitempty"`
	Servers []ChatServer `json:"servers"`
}
