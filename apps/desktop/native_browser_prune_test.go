//go:build !engine

package main

import (
	"testing"

	"qterm/internal/browser"
	"qterm/internal/config"
	"qterm/internal/project"
)

func TestPruneOrphanBrowserTabs(t *testing.T) {
	a, _, _ := newTestOrchestratorHarness(t)
	dir := t.TempDir()
	a.browser = browser.NewManager(nil, func(string) error { return nil })
	a.browser.EnablePersistence(dir)

	kept, _ := a.browser.Open("p1", "https://example.com/kept", true)
	homeKept, _ := a.browser.Open(project.HomeID, "https://example.com/home", false)
	goneProject, _ := a.browser.Open("p-gone", "https://example.com/gone", false)
	noLayout, _ := a.browser.Open("p1", "https://example.com/orphan", false)
	a.browser.FlushTabs()

	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Projects = []config.ProjectMeta{{ID: "p1"}}
		cfg.Layouts = config.LayoutStore{
			"p1": {
				Type:      "leaf",
				ID:        "pane-1",
				SessionID: "qterm-browser:projectId=p1&tabId=" + kept.ID,
				Tabs: []string{
					"qterm-browser:projectId=p1&tabId=" + kept.ID,
					"qterm-browser:projectId=p-gone&tabId=" + goneProject.ID,
				},
			},
			config.DefaultScope: {
				Type:      "leaf",
				ID:        "pane-2",
				SessionID: "qterm-browser:projectId=home&tabId=" + homeKept.ID,
				Tabs:      []string{"qterm-browser:projectId=home&tabId=" + homeKept.ID},
			},
		}
	})

	a.browser = browser.NewManager(nil, func(string) error { return nil })
	a.browser.EnablePersistence(dir)
	if err := a.browser.Restore(); err != nil {
		t.Fatalf("restore: %v", err)
	}
	a.pruneOrphanBrowserTabs()

	if _, ok := a.browser.Get(kept.ID); !ok {
		t.Fatal("expected layout-referenced tab to be kept")
	}
	if _, ok := a.browser.Get(homeKept.ID); !ok {
		t.Fatal("expected home tab referenced in default layout to be kept")
	}
	if _, ok := a.browser.Get(goneProject.ID); ok {
		t.Fatal("expected tab for deleted project to be pruned")
	}
	if _, ok := a.browser.Get(noLayout.ID); ok {
		t.Fatal("expected tab absent from every layout to be pruned")
	}
}

func TestClearingScopeLayoutClosesItsBrowserTabs(t *testing.T) {
	a, _, _ := newTestOrchestratorHarness(t)
	a.browser = browser.NewManager(nil, func(string) error { return nil })
	scoped, _ := a.browser.Open(project.HomeID, "https://example.com/scoped", true)
	shared, _ := a.browser.Open(project.HomeID, "https://example.com/shared", false)

	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Projects = []config.ProjectMeta{{ID: "p1"}}
		cfg.Layouts = config.LayoutStore{
			"p1": {
				Type:      "leaf",
				ID:        "pane-1",
				SessionID: "qterm-browser:projectId=home&tabId=" + scoped.ID,
				Tabs: []string{
					"qterm-browser:projectId=home&tabId=" + scoped.ID,
					"qterm-browser:projectId=home&tabId=" + shared.ID,
				},
			},
			config.DefaultScope: {
				Type:      "leaf",
				ID:        "pane-2",
				SessionID: "qterm-browser:projectId=home&tabId=" + shared.ID,
				Tabs:      []string{"qterm-browser:projectId=home&tabId=" + shared.ID},
			},
		}
	})

	if err := a.SaveLayout("p1", config.SplitNode{}); err != nil {
		t.Fatalf("clear layout: %v", err)
	}
	if _, ok := a.browser.Get(scoped.ID); ok {
		t.Fatal("expected browser tab only in cleared scope layout to close")
	}
	if _, ok := a.browser.Get(shared.ID); !ok {
		t.Fatal("expected browser tab still referenced in another scope to stay")
	}
}
