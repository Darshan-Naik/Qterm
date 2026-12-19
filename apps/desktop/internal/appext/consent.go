package appext

import (
	"fmt"
	"strings"
)

// InstallOrigin is who asked for an install.
type InstallOrigin string

const (
	OriginUser  InstallOrigin = "user"
	OriginAgent InstallOrigin = "agent"
	OriginLink  InstallOrigin = "link"
	// OriginAuto is the updater moving a catalog install along: nothing is
	// asked, and grants stay what the user agreed to before.
	OriginAuto InstallOrigin = "auto"
)

// ConsentRequest is what the user is asked before anything is installed.
type ConsentRequest struct {
	Manifest  Manifest
	Source    Source
	Origin    InstallOrigin
	Replacing bool
}

// Consent is the native dialog's copy.
type Consent struct {
	Title   string
	Message string
	Accept  string
}

const backgroundLine = "Run its own code in the background, with full access to this Mac"

// ConsentLines lists every grant the install would give.
func ConsentLines(m Manifest) []string {
	out := make([]string, 0, len(m.Capabilities)+1)
	for _, c := range m.Capabilities {
		label := CapabilityLabels[c]
		if label == "" {
			label = c
		}
		out = append(out, label)
	}
	if m.Main != "" {
		out = append(out, backgroundLine)
	}
	return out
}

func consentSource(s Source) string {
	switch s.Kind {
	case "link":
		return s.Location + " (linked, runs from there)"
	case "catalog", "builtin":
		return "The extension catalog"
	default:
		return s.Location
	}
}

// ConsentText builds the install dialog: who asks, where it is from, and
// everything it will be able to do.
func ConsentText(req ConsentRequest) Consent {
	m := req.Manifest
	verb := "Install"
	if req.Replacing {
		verb = "Update"
	}
	var parts []string
	desc := strings.TrimSpace(m.Description)
	if desc == "" {
		desc = "An app extension."
	}
	switch req.Origin {
	case OriginAgent:
		desc = "The agent asks to install this extension.\n\n" + desc
	case OriginLink:
		desc = "A link asks to install this extension. Only continue if you opened it yourself.\n\n" + desc
	}
	parts = append(parts, desc, "From: "+consentSource(req.Source))
	if lines := ConsentLines(m); len(lines) > 0 {
		parts = append(parts, "It will be able to:\n•  "+strings.Join(lines, "\n•  "))
	} else {
		parts = append(parts, "It changes how the app looks and adds its own panels. It asks for nothing else.")
	}
	parts = append(parts, "Only install extensions you trust.")
	return Consent{
		Title:   fmt.Sprintf("%s “%s” %s?", verb, m.Name, m.Version),
		Message: strings.Join(parts, "\n\n"),
		Accept:  verb,
	}
}
