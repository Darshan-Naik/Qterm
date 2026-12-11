package project

// ProjectColors is the fixed swatch palette for project rail accents.
// New projects walk it in order; older custom colors stay on the project.
var ProjectColors = []string{
	"#f87171",
	"#fbbf24",
	"#34d399",
	"#60a5fa",
	"#a78bfa",
	"#f472b6",
	"#94a3b8",
	"#fb923c",
	"#facc15",
	"#a3e635",
	"#4ade80",
	"#2dd4bf",
	"#22d3ee",
	"#38bdf8",
	"#818cf8",
	"#c084fc",
	"#e879f9",
	"#fb7185",
	"#d6a56c",
	"#a8a29e",
}

func nextColor(existing int) string {
	if len(ProjectColors) == 0 {
		return "#94a3b8"
	}
	if existing < 0 {
		existing = 0
	}
	return ProjectColors[existing%len(ProjectColors)]
}

func validColor(hex string) bool {
	if len(hex) != 7 || hex[0] != '#' {
		return false
	}
	for _, c := range hex[1:] {
		ok := (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F')
		if !ok {
			return false
		}
	}
	return true
}
