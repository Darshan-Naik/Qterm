package appext

const (
	terminalReadDefault = 4000
	// terminalReadBefore is what a call naming the terminal sessionId, as
	// they used to, gets when it doesn't say.
	terminalReadBefore = 64_000
	terminalReadMax    = 100_000
	maxTerminalInput   = 100_000
)

// terminalParam is the terminal a call names, by either of its names.
func terminalParam(params hostParams) (string, error) {
	if id := params.optStr("terminalId", 64); id != "" {
		return id, nil
	}
	if id := params.optStr("sessionId", 64); id != "" {
		return id, nil
	}
	return "", hostFail("%q must be a non-empty string.", "terminalId")
}

func (h *Host) terminalMethods() map[string]hostMethod {
	return map[string]hostMethod{
		"terminals.focused": {needs: "terminals:read", run: func(_ string, _ hostParams) (any, error) {
			if h.cb == nil {
				return map[string]any{"sessionId": ""}, nil
			}
			return map[string]any{"sessionId": h.cb.FocusedSessionID()}, nil
		}},
		"terminals.list": {needs: "terminals:read", run: func(_ string, params hostParams) (any, error) {
			if h.cb == nil {
				return []Terminal{}, nil
			}
			return h.cb.ListTerminals(params.optStr("projectId", 64)), nil
		}},
		// With command it is run in the new terminal, which stays open.
		"terminals.create": {needs: "terminals:control", run: func(_ string, params hostParams) (any, error) {
			if h.cb == nil {
				return nil, hostFail("The app is not ready.")
			}
			return h.cb.CreateTerminal(CreateTerminalRequest{
				ProjectID: params.optStr("projectId", 64), Name: params.optStr("name", 80),
				Cwd: params.optStr("cwd", 1000), Command: params.optStr("command", 4000),
			})
		}},
		// The tail of what one printed, as plain text. text is output by its
		// older name.
		"terminals.read": {needs: "terminals:read", run: func(_ string, params hostParams) (any, error) {
			id, err := terminalParam(params)
			if err != nil {
				return nil, err
			}
			limit := terminalReadDefault
			if params.optStr("terminalId", 64) == "" {
				limit = terminalReadBefore
			}
			if n, ok := asInt(params["maxChars"]); ok {
				limit = n
			} else if n, ok := asInt(params["maxBytes"]); ok {
				limit = n
			}
			if h.cb == nil {
				return nil, hostFail("The app is not ready.")
			}
			term, output, truncated, err := h.cb.ReadTerminal(id, min(max(limit, 200), terminalReadMax))
			if err != nil {
				return nil, err
			}
			return struct {
				Terminal
				Output    string `json:"output"`
				Text      string `json:"text"`
				Truncated bool   `json:"truncated"`
			}{term, output, output, truncated}, nil
		}},
		// Types input and presses Enter unless submit is false. text is typed
		// as it is, into the terminal in front when none is named.
		"terminals.write": {needs: "terminals:control", run: func(_ string, params hostParams) (any, error) {
			if h.cb == nil {
				return nil, hostFail("The app is not ready.")
			}
			input, submit := params.raw("input", maxTerminalInput)
			if !submit {
				input, _ = params.raw("text", maxTerminalInput)
			}
			if given, ok := params["submit"].(bool); ok {
				submit = given
			}
			if input == "" && !submit {
				return nil, hostFail("%q must be text.", "input")
			}
			id, err := terminalParam(params)
			if err != nil {
				if id = h.cb.FocusedSessionID(); id == "" {
					return nil, hostFail("No terminal is focused.")
				}
			}
			if submit {
				input += "\r"
			}
			if err := h.cb.WriteSession(id, input); err != nil {
				return nil, err
			}
			return map[string]any{"ok": true, "sessionId": id, "terminalId": id}, nil
		}},
		"terminals.interrupt": {needs: "terminals:control", run: func(_ string, params hostParams) (any, error) {
			id, err := terminalParam(params)
			if err != nil {
				return nil, err
			}
			if h.cb == nil {
				return nil, hostFail("The app is not ready.")
			}
			if s, ok := h.cb.GetSession(id); ok {
				if err := refuseReadOnly(s, "interrupt"); err != nil {
					return nil, err
				}
			}
			if err := h.cb.InterruptTerminal(id); err != nil {
				return nil, err
			}
			return map[string]any{"ok": true}, nil
		}},
	}
}
