package lsp

type ServerState string

const (
	StateIdle        ServerState = "idle"
	StateInstalling  ServerState = "installing"
	StateStarting    ServerState = "starting"
	StateReady       ServerState = "ready"
	StateUnavailable ServerState = "unavailable"
	StateError       ServerState = "error"
)

type ServerStatus struct {
	ProjectID  string      `json:"projectId"`
	LanguageID string      `json:"languageId"`
	State      ServerState `json:"state"`
	Detail     string      `json:"detail,omitempty"`
}

type Response struct {
	OK     bool        `json:"ok"`
	Result interface{} `json:"result,omitempty"`
	Error  string      `json:"error,omitempty"`
}

type DiagnosticsEvent struct {
	ProjectID    string        `json:"projectId"`
	LanguageID   string        `json:"languageId"`
	URI          string        `json:"uri"`
	Diagnostics  []interface{} `json:"diagnostics"`
}
