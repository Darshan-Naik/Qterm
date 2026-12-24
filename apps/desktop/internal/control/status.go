package control

// StatusReached reports whether a session got to what a waiting tool asked
// for. until may be "" (anything new since baseline), "idle" (at rest),
// "awaiting" (needs input), "working" (turn in progress) or "dead".
func StatusReached(cur, baseline SessionStatus, until string) bool {
	switch until {
	case "idle":
		return cur.Alive && !cur.Working && !cur.AwaitingInput
	case "awaiting", "needs_input":
		return cur.AwaitingInput
	case "working":
		return cur.Working
	case "dead":
		return !cur.Alive
	default:
		return cur != baseline
	}
}
