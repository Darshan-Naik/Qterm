package config

import "time"

// AgentAccount is one more account an agent's CLI is signed in to, besides the
// login the CLI has by itself. What it is signed in as is the CLI's to know; its
// folder is under the data folder, by its id.
type AgentAccount struct {
	// ID never changes: where its login is kept goes by it.
	ID        string `json:"id"`
	AdapterID string `json:"adapterId"`
	// Name is what the user calls it; empty shows who it is signed in as.
	Name    string    `json:"name,omitempty"`
	AddedAt time.Time `json:"addedAt,omitempty"`
}

// OwnAccount names the CLI's own login where an empty account means "whichever
// is in use". On record the own login is always empty.
const OwnAccount = "own"

// Account is one of an agent's further accounts.
func (c AppConfig) Account(adapterID, id string) (AgentAccount, bool) {
	if id == "" {
		return AgentAccount{}, false
	}
	for _, acc := range c.AgentAccounts {
		if acc.ID == id && acc.AdapterID == adapterID {
			return acc, true
		}
	}
	return AgentAccount{}, false
}

// AccountsOf are an agent's further accounts, in the order they were added.
func (c AppConfig) AccountsOf(adapterID string) []AgentAccount {
	var out []AgentAccount
	for _, acc := range c.AgentAccounts {
		if acc.AdapterID == adapterID {
			out = append(out, acc)
		}
	}
	return out
}

// AccountInUse is the account an agent's new sessions run on; "" is the CLI's
// own login.
func (c AppConfig) AccountInUse(adapterID string) string {
	if acc, ok := c.Account(adapterID, c.ActiveAccounts[adapterID]); ok {
		return acc.ID
	}
	return ""
}
