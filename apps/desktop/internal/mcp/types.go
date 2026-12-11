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
