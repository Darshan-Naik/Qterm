package machines

import (
	"slices"
	"strings"

	"qterm/internal/tailnet"
)

// hostOf is the computer an address is of: "me@devbox:2222" is devbox's.
func hostOf(address string) string {
	args := target(address)
	host := args[len(args)-1]
	return strings.ToLower(host[strings.LastIndexByte(host, '@')+1:])
}

// Suggest picks the computers of the user's network that could be added: those
// the host runs on, which aren't added yet and aren't in the SSH config, where
// they can be picked with all the user set up for them. Any that are off come last.
func Suggest(computers []tailnet.Computer, added []string, known []KnownHost) []tailnet.Computer {
	taken := map[string]bool{}
	hosts := map[string]string{}
	for _, h := range known {
		hosts[strings.ToLower(h.Alias)] = strings.ToLower(h.Host)
		taken[strings.ToLower(h.Host)] = true
	}
	for _, address := range added {
		host := hostOf(address)
		if at, ok := hosts[host]; ok {
			host = at
		}
		taken[host] = true
	}
	out := []tailnet.Computer{}
	for _, c := range computers {
		runs := strings.EqualFold(c.OS, "linux") || strings.EqualFold(c.OS, "macOS")
		// A VPN's ways out are listed like the user's own servers, by the hundred.
		rented := strings.HasSuffix(c.Address, ".mullvad.ts.net")
		if runs && !rented && !taken[strings.ToLower(c.Name)] && !taken[strings.ToLower(c.Address)] && !taken[c.IP] {
			out = append(out, c)
		}
	}
	slices.SortStableFunc(out, func(a, b tailnet.Computer) int {
		switch {
		case a.Online == b.Online:
			return 0
		case a.Online:
			return -1
		}
		return 1
	})
	return out
}
