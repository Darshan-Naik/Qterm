package notch

// ForUser leaves out what is a bot's own business. Its workers show only
// while one waits on the user, and the bot itself only for what it says: that
// it is at work is on its own chip.
func (a Activity) ForUser(isBot, isWorker, waitsOnUser func(sessionID string) bool) Activity {
	news := func(rows []Row, running bool) []Row {
		out := make([]Row, 0, len(rows))
		for _, r := range rows {
			if isWorker(r.SessionID) && !waitsOnUser(r.SessionID) {
				continue
			}
			if running && isBot(r.SessionID) {
				continue
			}
			out = append(out, r)
		}
		return out
	}
	return Activity{
		Waiting: news(a.Waiting, false),
		Running: news(a.Running, true),
		Done:    news(a.Done, false),
	}
}

func (a Activity) orEmpty() Activity {
	if a.Waiting == nil {
		a.Waiting = []Row{}
	}
	if a.Running == nil {
		a.Running = []Row{}
	}
	if a.Done == nil {
		a.Done = []Row{}
	}
	return a
}
