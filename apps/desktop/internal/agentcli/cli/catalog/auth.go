package catalog

import "qterm/internal/agentcli/core"

// copilotAuth reads who is signed in from the CLI's settings; the token
// itself stays in the keychain.
func copilotAuth(env core.Env) core.Auth {
	doc := core.ReadJSONObject(core.ExpandHome("~/.copilot/config.json"))
	if login := copilotLogin(doc); login != "" {
		return core.Auth{Status: core.AuthConnected, Detail: login}
	}
	for _, key := range []string{"COPILOT_GITHUB_TOKEN", "GH_TOKEN", "GITHUB_TOKEN"} {
		if env != nil && env(key) != "" {
			return core.Auth{Status: core.AuthConnected, Detail: "Token"}
		}
	}
	return core.Auth{Status: core.AuthNotSignedIn}
}

func copilotLogin(doc map[string]any) string {
	users, _ := doc["logged_in_users"].([]any)
	for _, who := range append([]any{doc["lastLoggedInUser"], doc["last_logged_in_user"]}, users...) {
		switch v := who.(type) {
		case string:
			if v != "" {
				return v
			}
		case map[string]any:
			if login := core.FirstString(v, "login", "username"); login != "" {
				return login
			}
		}
	}
	return ""
}
