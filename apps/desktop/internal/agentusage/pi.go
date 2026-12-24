package agentusage

func scanPi(r *Report, m *Machine) {
	scanFiles(r, listJSONL(m.path(".pi", "agent", "sessions")), replyParser("pi"))
}
