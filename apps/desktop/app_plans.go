package main

import (
	"bufio"
	"os"
	"path/filepath"
	"sort"
	"strings"
)

const maxAgentPlans = 50

// AgentPlanEntry describes one on-disk agent plan markdown file for Quick Open.
type AgentPlanEntry struct {
	Name      string `json:"name"`
	Path      string `json:"path"`
	ModTimeMs int64  `json:"modTimeMs"`
}

// ListAgentPlans scans known agent plan directories and returns up to 50 of the
// most recently modified markdown plan files.
func (a *App) ListAgentPlans() []AgentPlanEntry {
	home, err := os.UserHomeDir()
	if err != nil || strings.TrimSpace(home) == "" {
		return []AgentPlanEntry{}
	}
	return listAgentPlansFrom(home)
}

func listAgentPlansFrom(home string) []AgentPlanEntry {
	entries := make([]AgentPlanEntry, 0, 16)
	seen := make(map[string]struct{})

	addFile := func(path, fallbackName string) {
		clean := filepath.Clean(path)
		if _, dup := seen[clean]; dup {
			return
		}
		info, err := os.Stat(clean)
		if err != nil || info.IsDir() {
			return
		}
		seen[clean] = struct{}{}
		name := readPlanHeading(clean)
		if name == "" {
			name = fallbackName
		}
		entries = append(entries, AgentPlanEntry{
			Name:      name,
			Path:      clean,
			ModTimeMs: info.ModTime().UnixMilli(),
		})
	}

	// 1. ~/.claude/plans/*.md
	claudeMatches, _ := filepath.Glob(filepath.Join(home, ".claude", "plans", "*.md"))
	for _, p := range claudeMatches {
		base := strings.TrimSuffix(filepath.Base(p), filepath.Ext(p))
		addFile(p, base)
	}

	// 2. ~/.gemini/antigravity-cli/brain/*/implementation_plan.md
	brainMatches, _ := filepath.Glob(filepath.Join(home, ".gemini", "antigravity-cli", "brain", "*", "implementation_plan.md"))
	for _, p := range brainMatches {
		parent := filepath.Base(filepath.Dir(p))
		fallback := "implementation_plan.md"
		if parent != "" && parent != "." {
			fallback = parent + " · implementation_plan.md"
		}
		addFile(p, fallback)
	}

	sort.Slice(entries, func(i, j int) bool {
		if entries[i].ModTimeMs != entries[j].ModTimeMs {
			return entries[i].ModTimeMs > entries[j].ModTimeMs
		}
		return entries[i].Path < entries[j].Path
	})
	if len(entries) > maxAgentPlans {
		entries = entries[:maxAgentPlans]
	}
	return entries
}

// readPlanHeading returns the first top-level markdown heading in path, if any.
func readPlanHeading(path string) string {
	f, err := os.Open(path)
	if err != nil {
		return ""
	}
	defer f.Close()

	sc := bufio.NewScanner(f)
	for i := 0; i < 40 && sc.Scan(); i++ {
		line := strings.TrimSpace(sc.Text())
		if strings.HasPrefix(line, "# ") {
			title := strings.TrimSpace(strings.TrimPrefix(line, "# "))
			if title != "" {
				runes := []rune(title)
				if len(runes) > 80 {
					return string(runes[:79]) + "…"
				}
				return title
			}
		}
	}
	return ""
}
