//go:build !engine

package main

import (
	"strings"
	"testing"

	"github.com/wailsapp/wails/v3/pkg/application"
)

func checkedThemes(a *App, labels ...string) []string {
	menu := application.NewMenu()
	a.fillThemeMenu(menu)
	var out []string
	for _, label := range labels {
		if item := menu.FindByLabel(label); item != nil && item.Checked() {
			out = append(out, label)
		}
	}
	return out
}

func TestThemeMenuMarksTheReportedTheme(t *testing.T) {
	a := &App{}
	if got := checkedThemes(a, "System", "Dark", "Modern Dark", "Light"); len(got) != 1 || got[0] != "System" {
		t.Fatalf("before any report, marked = %v, want System", got)
	}
	a.ReportThemes(MenuThemes{
		Current:    "acme:night",
		Extensions: []MenuTheme{{Key: "acme:day", Label: "Acme Day"}, {Key: "acme:night", Label: "Acme Night"}},
	})
	got := checkedThemes(a, "System", "Dark", "Modern Dark", "Light", "Acme Day", "Acme Night")
	if len(got) != 1 || got[0] != "Acme Night" {
		t.Fatalf("marked = %v, want only Acme Night", got)
	}
	a.ReportThemes(MenuThemes{Current: "modern-dark"})
	if got := checkedThemes(a, "System", "Modern Dark", "Acme Night"); len(got) != 1 || got[0] != "Modern Dark" {
		t.Fatalf("marked = %v, want only Modern Dark", got)
	}
}

func TestMenuThemesClean(t *testing.T) {
	many := make([]MenuTheme, maxMenuThemes+5)
	for i := range many {
		many[i] = MenuTheme{Key: "x:" + strings.Repeat("a", i+1), Label: "T"}
	}
	tests := []struct {
		name        string
		in          MenuThemes
		wantCurrent string
		wantExt     int
	}{
		{"unknown current falls back", MenuThemes{Current: "gone:theme"}, "system", 0},
		{"built-in current kept", MenuThemes{Current: " light "}, "light", 0},
		{"blank and repeated entries dropped", MenuThemes{Current: "a:b", Extensions: []MenuTheme{
			{Key: "a:b", Label: "B"}, {Key: "a:b", Label: "Again"}, {Key: "", Label: "No key"}, {Key: "a:c"},
		}}, "a:b", 1},
		{"list is capped", MenuThemes{Current: "dark", Extensions: many}, "dark", maxMenuThemes},
		{"long names are cut", MenuThemes{Current: "dark", Extensions: []MenuTheme{{Key: "a:b", Label: strings.Repeat("é", 200)}}}, "dark", 1},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := tt.in.clean()
			if got.Current != tt.wantCurrent || len(got.Extensions) != tt.wantExt {
				t.Fatalf("clean() = %q with %d extensions, want %q with %d", got.Current, len(got.Extensions), tt.wantCurrent, tt.wantExt)
			}
			for _, e := range got.Extensions {
				if n := len([]rune(e.Label)); n > maxMenuThemeNameLen {
					t.Fatalf("label has %d characters", n)
				}
			}
		})
	}
}
