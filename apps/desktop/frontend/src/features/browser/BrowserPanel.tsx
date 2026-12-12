import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { X } from "lucide-react";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import {
  BrowserAddNote,
  BrowserNotes,
  BrowserRemoveNote,
  BrowserStartPick,
  BrowserStopPick,
} from "../../../wailsjs/go/main/App";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { redockPanel } from "@/features/panels";
import { useUI } from "@/store/ui";
import { AnnotationComposer } from "./AnnotationComposer";
import { AnnotationTray } from "./AnnotationTray";
import { BrowserFindBar } from "./BrowserFindBar";
import { BrowserPageHost } from "./BrowserPageHost";
import { BrowserProgressBar } from "./BrowserProgressBar";
import { BrowserTabStrip } from "./BrowserTabStrip";
import { BrowserToolbar } from "./BrowserToolbar";
import { errorText } from "./address";
import { closeTab, navigateTab, openInBrowserTab, selectTab } from "./actions";
import { closeBrowserPanel } from "./open";
import { activeTabOf, useBrowserTabs } from "./tabsStore";
import type { BrowserNote, BrowserNoteElement } from "./types";

type BrowserPanelProps = {
  embedded?: boolean;
  undocked?: boolean;
};

/** The built-in browser: tabs, toolbar, and the page laid over its body. */
export function BrowserPanel({ embedded = false, undocked = false }: BrowserPanelProps) {
  const projectId = useUI((s) => s.browserPanel?.projectId);
  const tabs = useBrowserTabs(projectId);
  const active = activeTabOf(tabs);
  const activeId = active?.id ?? null;
  const [findOpen, setFindOpen] = useState(false);
  const [focusToken, setFocusToken] = useState(0);
  const [picking, setPicking] = useState<string | null>(null);
  const [picked, setPicked] = useState<{ tabId: string; element: BrowserNoteElement } | null>(null);
  const [notes, setNotes] = useState<BrowserNote[]>([]);

  const loadNotes = useCallback((tabId: string | null) => {
    if (!tabId) {
      setNotes([]);
      return;
    }
    void BrowserNotes(tabId).then((list) => setNotes(((list as BrowserNote[] | null) ?? []).slice()));
  }, []);

  useEffect(() => {
    loadNotes(activeId);
    setFindOpen(false);
  }, [activeId, loadNotes]);

  useEffect(() => {
    const offNotes = EventsOn("browser:notes", (p: { tabId?: string }) => {
      if (p?.tabId === activeId) loadNotes(activeId);
    });
    const offPicked = EventsOn("browser:picked", (p: { tabId?: string; element?: BrowserNoteElement }) => {
      if (p?.tabId && p.element) {
        setPicking(null);
        setPicked({ tabId: p.tabId, element: p.element });
      }
    });
    const offCancel = EventsOn("browser:pick-cancel", (p: { tabId?: string }) => {
      setPicking((cur) => (cur === p?.tabId ? null : cur));
    });
    return () => {
      offNotes?.();
      offPicked?.();
      offCancel?.();
    };
  }, [activeId, loadNotes]);

  // Leaving a tab mid-pick ends the pick there.
  useEffect(() => {
    return () => {
      if (picking) void BrowserStopPick(picking).catch(() => {});
    };
  }, [picking]);

  if (!projectId) return null;

  const submitAddress = (input: string) => {
    if (active) void navigateTab(active.id, input);
    else void openInBrowserTab(projectId, input);
  };

  const togglePick = () => {
    if (!active) return;
    if (picking === active.id) {
      setPicking(null);
      return;
    }
    setPicked(null);
    void BrowserStartPick(active.id)
      .then(() => setPicking(active.id))
      .catch((e) => toast.error(errorText(e, "Couldn't start commenting")));
  };

  const composer = picked && picked.tabId === activeId ? picked : null;

  return (
    <aside
      className={
        embedded
          ? "flex h-full min-h-0 w-full flex-col bg-sidebar text-sidebar-foreground"
          : "flex h-full w-[320px] shrink-0 flex-col border-r border-border/60 bg-background"
      }
      onKeyDown={(e) => {
        const mod = e.metaKey || e.ctrlKey;
        if (mod && e.key.toLowerCase() === "f" && active) {
          e.preventDefault();
          setFindOpen(true);
        } else if (mod && e.key.toLowerCase() === "l") {
          e.preventDefault();
          setFocusToken((n) => n + 1);
        }
      }}
    >
      <BrowserTabStrip
        tabs={tabs}
        activeId={activeId}
        undocked={undocked}
        onSelect={selectTab}
        onClose={closeTab}
        onNew={() => {
          void openInBrowserTab(projectId, "about:blank").then(() => setFocusToken((n) => n + 1));
        }}
        trailing={
          undocked ? (
            <WithTooltip label="Dock browser">
              <Button type="button" size="icon" variant="ghost" className="size-7 text-muted-foreground" aria-label="Dock browser" onClick={() => void redockPanel("browser")}>
                <X className="size-3.5" />
              </Button>
            </WithTooltip>
          ) : (
            <WithTooltip label="Close browser">
              <Button type="button" size="icon" variant="ghost" className="size-7 text-muted-foreground" aria-label="Close browser" onClick={() => closeBrowserPanel()}>
                <X className="size-3.5" />
              </Button>
            </WithTooltip>
          )
        }
      />
      <BrowserToolbar
        tab={active}
        picking={!!active && picking === active.id}
        focusToken={focusToken}
        onSubmit={submitAddress}
        onFind={() => setFindOpen(true)}
        onTogglePick={togglePick}
      />
      <BrowserProgressBar loading={!!active?.loading} progress={active?.progress ?? 0} />
      {active?.error && !active.loading ? (
        <div className="shrink-0 truncate px-3 py-1 text-[11px] text-destructive" title={active.error}>
          {active.error}
        </div>
      ) : null}
      {findOpen && active ? <BrowserFindBar tabId={active.id} onClose={() => setFindOpen(false)} /> : null}
      {composer ? (
        <AnnotationComposer
          key={composer.element.selector}
          element={composer.element}
          onCancel={() => {
            setPicked(null);
            void BrowserStopPick(composer.tabId).catch(() => {});
          }}
          onSave={(comment) => {
            void BrowserAddNote(composer.tabId, comment, composer.element)
              .then(() => setPicked(null))
              .catch((e) => toast.error(errorText(e, "Couldn't save the comment")));
          }}
        />
      ) : null}
      <BrowserPageHost tab={active} undocked={undocked} onOpen={submitAddress} />
      {active ? (
        <AnnotationTray
          notes={notes}
          onRemove={(id) => BrowserRemoveNote(active.id, id)}
          onClear={() => BrowserRemoveNote(active.id, "")}
        />
      ) : null}
    </aside>
  );
}
