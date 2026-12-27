package activity

// Ask is why an agent stopped on the user, as far as its hooks say.
type Ask string

const (
	AskApproval Ask = "approval"
	AskInput    Ask = "input"
	AskQuestion Ask = "question"
	// AskLink: a step to take in the browser.
	AskLink Ask = "link"
	// AskResume: paused on a usage limit that reset while the machine slept.
	AskResume Ask = "resume"
	// AskRestart: it gave up waiting for a usage limit.
	AskRestart Ask = "restart"
)

// Headline follows the session's name.
func (a Ask) Headline() string {
	switch a {
	case AskApproval:
		return "needs your approval"
	case AskInput:
		return "needs your input"
	case AskQuestion:
		return "has a question"
	case AskLink:
		return "needs you to open a link"
	case AskResume:
		return "is paused after a usage limit"
	case AskRestart:
		return "stopped waiting on a usage limit"
	}
	return "needs input"
}

// notice says it in a sentence; "" when there is nothing to add.
func (a Ask) notice() string {
	switch a {
	case AskApproval:
		return "The agent is asking permission to continue."
	case AskInput:
		return "The agent is waiting for you before it can continue."
	case AskQuestion:
		return "The agent is waiting for your answer."
	case AskLink:
		return "The agent is waiting on a browser step."
	case AskResume:
		return "The usage limit reset while your Mac slept. Tell the agent to carry on."
	case AskRestart:
		return "The agent gave up resuming on its own. Start it again when you are ready."
	}
	return ""
}
