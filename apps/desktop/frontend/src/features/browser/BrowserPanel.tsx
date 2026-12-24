import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Call } from "@wailsio/runtime";
import { Network, Terminal, X } from "lucide-react";
import { toast } from "sonner";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import {
  BrowserAddNote,
  BrowserNotes,
  BrowserRemoveNote,
  BrowserStartPick,
  BrowserStopPick,
} from "../../../wailsjs/go/main/App";
import { registerFindHandler } from "@/lib/findController";
import { projectAccent } from "@/lib/projectColors";
import { isUnbound } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import { redockPanel } from "@/features/panels";
import { useUI } from "@/store/ui";
import { AnnotationComposer } from "./AnnotationComposer";
import { AnnotationTray } from "./AnnotationTray";
import { BrowserFindBar } from "./BrowserFindBar";
import { PasswordOfferBar } from "@/features/browser-passwords";
import { BrowserInspectorContext, type BrowserInspectorTab } from "./BrowserMenu";
import { BrowserPageHost } from "./BrowserPageHost";
import { BrowserProgressBar } from "./BrowserProgressBar";
import { BrowserTabStrip } from "./BrowserTabStrip";
import { BrowserToolbar } from "./BrowserToolbar";
import { ConsolePanel } from "./ConsolePanel";
import { NetworkPanel } from "./NetworkPanel";
import { PermissionBar } from "./PermissionBar";
import {
  PageSketchBar,
  PageSketchCanvas,
  SKETCH_COLORS,
  SKETCH_WIDTHS,
  compositeSketchToDataURL,
  type SketchShape,
  type SketchShapeKind,
  type SketchTextDraft,
  type SketchTool,
} from "./PageSketch";
import { errorText } from "./address";
import { closeTab, navigateTab, openInBrowserTab, selectTab } from "./actions";
import { closeBrowserPanel } from "./open";
import { captureTabSnapshot, getCachedTabSnapshot } from "./snapshot";
import { activeTabOf, useBrowserTabs } from "./tabsStore";
import type { BrowserNote, BrowserNoteElement } from "./types";

type BrowserPanelProps = {
  embedded?: boolean;
  undocked?: boolean;
};

const INSPECTOR_HEIGHT_KEY = "qterm.browserInspectorHeight";
const MIN_INSPECTOR_HEIGHT = 140;
const MAX_INSPECTOR_HEIGHT = 480;
const DEFAULT_INSPECTOR_HEIGHT = 220;

function loadInspectorHeight(): number {
  try {
    const raw = window.localStorage.getItem(INSPECTOR_HEIGHT_KEY);
    const parsed = raw ? Number.parseInt(raw, 10) : Number.NaN;
    if (Number.isFinite(parsed)) {
      return Math.min(MAX_INSPECTOR_HEIGHT, Math.max(MIN_INSPECTOR_HEIGHT, parsed));
    }
  } catch {
    // ignore
  }
  return DEFAULT_INSPECTOR_HEIGHT;
}

function saveInspectorHeight(height: number) {
  try {
    window.localStorage.setItem(INSPECTOR_HEIGHT_KEY, String(Math.round(height)));
  } catch {
    // ignore
  }
}

/** The built-in browser: tabs, toolbar, annotation studio, and the page laid over its body. */
export function BrowserPanel({ embedded = false, undocked = false }: BrowserPanelProps) {
  const projectId = useUI((s) => s.browserPanel?.projectId);
  const projects = useUI((s) => s.projects);
  const tabs = useBrowserTabs(projectId);
  const active = activeTabOf(tabs);
  const activeId = active?.id ?? null;
  const project =
    projectId && !isUnbound(projectId) ? projects.find((p) => p.id === projectId) : undefined;
  const accentColor = project?.color ? projectAccent(project.color) : null;

  const [findOpen, setFindOpen] = useState(false);
  const [findFocusToken, setFindFocusToken] = useState(0);
  const [focusToken, setFocusToken] = useState(0);
  const panelRef = useRef<HTMLElement>(null);
  const [annotatingTabId, setAnnotatingTabId] = useState<string | null>(null);
  const [picked, setPicked] = useState<{ tabId: string; element: BrowserNoteElement } | null>(null);
  const [notes, setNotes] = useState<BrowserNote[]>([]);
  const [inspectorTab, setInspectorTab] = useState<BrowserInspectorTab | null>(null);
  const [inspectorHeight, setInspectorHeight] = useState<number>(loadInspectorHeight);

  const onToggleInspector = useCallback((next: BrowserInspectorTab) => {
    setInspectorTab((cur) => (cur === next ? null : next));
  }, []);

  const inspectorContext = useMemo(
    () => ({ activeInspector: inspectorTab, onToggleInspector }),
    [inspectorTab, onToggleInspector]
  );

  const startResizeInspector = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startY = e.clientY;
    const startHeight = inspectorHeight;
    let latest = startHeight;
    const onMove = (ev: PointerEvent) => {
      const panelHeight = panelRef.current?.getBoundingClientRect().height ?? 720;
      const maxH = Math.min(MAX_INSPECTOR_HEIGHT, Math.max(MIN_INSPECTOR_HEIGHT, Math.floor(panelHeight * 0.65)));
      latest = Math.min(maxH, Math.max(MIN_INSPECTOR_HEIGHT, startHeight + (startY - ev.clientY)));
      setInspectorHeight(latest);
    };
    const onUp = () => {
      saveInspectorHeight(latest);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  // Sketch drawing state when annotating a tab.
  const svgRef = useRef<SVGSVGElement>(null);
  const [tool, setTool] = useState<SketchTool>("pick");
  const [shapeTool, setShapeTool] = useState<SketchShapeKind>("rect");
  const [color, setColor] = useState<string>(SKETCH_COLORS[0]);
  const [strokeWidth, setStrokeWidth] = useState<number>(SKETCH_WIDTHS[1]);
  const [shapes, setShapes] = useState<SketchShape[]>([]);
  const [past, setPast] = useState<SketchShape[][]>([]);
  const [future, setFuture] = useState<SketchShape[][]>([]);
  const [drawing, setDrawing] = useState<SketchShape | null>(null);
  const [textDraft, setTextDraft] = useState<SketchTextDraft | null>(null);
  const [addingSketch, setAddingSketch] = useState(false);
  const [pendingDiscardAction, setPendingDiscardAction] = useState<"close" | "pick" | null>(null);

  const annotating = !!activeId && annotatingTabId === activeId;
  const sketching = annotating && tool !== "pick";

  const resetSketch = useCallback(() => {
    setShapes([]);
    setPast([]);
    setFuture([]);
    setDrawing(null);
    setTextDraft(null);
    setPendingDiscardAction(null);
  }, []);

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
    setPicked(null);
    resetSketch();
    setTool("pick");
    setAnnotatingTabId((cur) => (cur === activeId ? cur : null));
  }, [activeId, loadNotes, resetSketch]);

  // Keep native element picker synchronized with annotating + tool === "pick".
  useEffect(() => {
    if (!activeId || !annotating || tool !== "pick" || picked) return;
    let cancelled = false;
    void BrowserStartPick(activeId).catch((e) => {
      if (!cancelled) toast.error(errorText(e, "Couldn't start commenting"));
    });
    return () => {
      cancelled = true;
      void BrowserStopPick(activeId).catch(() => {});
    };
  }, [activeId, annotating, tool, picked]);

  useEffect(() => {
    const offNotes = EventsOn("browser:notes", (p: { tabId?: string }) => {
      if (p?.tabId === activeId) loadNotes(activeId);
    });
    const offPicked = EventsOn("browser:picked", (p: { tabId?: string; element?: BrowserNoteElement }) => {
      if (p?.tabId && p.element) {
        setPicked({ tabId: p.tabId, element: p.element });
      }
    });
    const offCancel = EventsOn("browser:pick-cancel", (p: { tabId?: string }) => {
      if (p?.tabId && p.tabId === annotatingTabId) {
        setPicked(null);
        setAnnotatingTabId(null);
      }
    });
    return () => {
      offNotes?.();
      offPicked?.();
      offCancel?.();
    };
  }, [activeId, annotatingTabId, loadNotes]);

  const commitShapes = useCallback((next: SketchShape[], before: SketchShape[]) => {
    setPast((p) => [...p, before]);
    setFuture([]);
    setShapes(next);
  }, []);

  const undo = useCallback(() => {
    if (past.length === 0) return;
    setFuture((f) => [...f, shapes]);
    setShapes(past[past.length - 1]);
    setPast((p) => p.slice(0, -1));
  }, [past, shapes]);

  const redo = useCallback(() => {
    if (future.length === 0) return;
    setPast((p) => [...p, shapes]);
    setShapes(future[future.length - 1]);
    setFuture((f) => f.slice(0, -1));
  }, [future, shapes]);

  const commitText = useCallback(() => {
    if (!textDraft) return;
    const text = textDraft.value.trim();
    if (text) {
      commitShapes(
        [...shapes, { id: crypto.randomUUID(), kind: "text", color, width: strokeWidth, at: textDraft.at, text }],
        shapes
      );
    }
    setTextDraft(null);
  }, [textDraft, shapes, color, strokeWidth, commitShapes]);

  const exitAnnotation = useCallback(() => {
    if (activeId) void BrowserStopPick(activeId).catch(() => {});
    setPicked(null);
    resetSketch();
    setTool("pick");
    setAnnotatingTabId(null);
  }, [activeId, resetSketch]);

  const requestExitAnnotation = useCallback(() => {
    if (shapes.length > 0) {
      setPendingDiscardAction("close");
      return;
    }
    exitAnnotation();
  }, [shapes.length, exitAnnotation]);

  if (!projectId) return null;

  const submitAddress = (input: string) => {
    if (active) void navigateTab(active.id, input);
    else void openInBrowserTab(projectId, input);
  };

  const toggleAnnotate = () => {
    if (!active) return;
    if (annotating) {
      requestExitAnnotation();
      return;
    }
    setPicked(null);
    resetSketch();
    setTool("pick");
    setAnnotatingTabId(active.id);
    // Warm the snapshot so switching to a drawing tool is instant.
    void captureTabSnapshot(active.id, { force: true });
  };

  const selectTool = async (next: SketchTool) => {
    if (!active) return;
    if (textDraft) commitText();
    if (next === "pick") {
      if (shapes.length > 0) {
        setPendingDiscardAction("pick");
        return;
      }
      setPicked(null);
      setTool("pick");
      return;
    }
    setPicked(null);
    if (tool === "pick") {
      await BrowserStopPick(active.id).catch(() => {});
      await captureTabSnapshot(active.id, { force: true });
    }
    setTool(next);
  };

  const addSketchAnnotation = async () => {
    if (!active || addingSketch || shapes.length === 0) return;
    setAddingSketch(true);
    try {
      const snap = getCachedTabSnapshot(active.id) ?? (await captureTabSnapshot(active.id, { force: true }));
      if (!snap) {
        toast.error("Couldn't capture the page snapshot");
        return;
      }
      const rect = svgRef.current?.getBoundingClientRect();
      const pngDataUrl = await compositeSketchToDataURL(
        snap,
        rect?.width ?? 0,
        rect?.height ?? 0,
        shapes
      );
      await Call.ByName("main.App.BrowserAddSketchNote", active.id, "", pngDataUrl);
      resetSketch();
      setTool("pick");
      toast.success("Marked screenshot added");
    } catch (e) {
      toast.error(errorText(e, "Couldn't save the marked screenshot"));
    } finally {
      setAddingSketch(false);
    }
  };

  const closeBrowser = () => {
    if (undocked) void redockPanel("browser");
    else closeBrowserPanel();
  };

  const handleCloseTab = (tabId: string) => {
    const wasLast = tabs.length <= 1;
    closeTab(tabId);
    if (wasLast) closeBrowser();
  };

  const handleNewTab = () => {
    void openInBrowserTab(projectId, "about:blank").then(() => setFocusToken((n) => n + 1));
  };

  useEffect(() => {
    if (!activeId) return;
    return registerFindHandler(
      "browser",
      () => {
        setFindOpen(true);
        setFindFocusToken((n) => n + 1);
        return true;
      },
      () => {
        if (undocked) return true;
        const el = panelRef.current;
        if (!el) return false;
        const activeEl = document.activeElement;
        if (activeEl && el.contains(activeEl)) return true;
        // When the native child webview holds focus, document.hasFocus() is false
        // on the host webview while the browser panel is open.
        if (!document.hasFocus()) return true;
        return false;
      },
    );
  }, [activeId, undocked]);

  const composer = picked && picked.tabId === activeId ? picked : null;

  return (
    <aside
      ref={panelRef}
      data-browser-panel=""
      className={
        embedded
          ? "flex h-full min-h-0 w-full flex-col bg-panel text-foreground"
          : "flex h-full w-[320px] shrink-0 flex-col border-r border-border bg-panel text-foreground"
      }
      onKeyDown={(e) => {
        const mod = e.metaKey || e.ctrlKey;
        if (mod && e.key.toLowerCase() === "f" && active) {
          e.preventDefault();
          setFindOpen(true);
          setFindFocusToken((n) => n + 1);
        } else if (mod && e.key.toLowerCase() === "l") {
          e.preventDefault();
          setFocusToken((n) => n + 1);
        }
      }}
    >
      <BrowserTabStrip
        tabs={tabs}
        activeId={activeId}
        accentColor={accentColor}
        undocked={undocked}
        onSelect={selectTab}
        onClose={handleCloseTab}
        onCloseEmpty={closeBrowser}
      />
      <BrowserInspectorContext.Provider value={inspectorContext}>
        <BrowserToolbar
          tab={active}
          picking={annotating}
          focusToken={focusToken}
          undocked={undocked}
          onSubmit={submitAddress}
          onNewTab={handleNewTab}
          onFind={() => {
            setFindOpen(true);
            setFindFocusToken((n) => n + 1);
          }}
          onTogglePick={toggleAnnotate}
          onCloseBrowser={closeBrowser}
        />
      </BrowserInspectorContext.Provider>
      <BrowserProgressBar loading={!!active?.loading} progress={active?.progress ?? 0} />
      {active?.error && !active.loading ? (
        <div className="shrink-0 truncate px-3 py-1 text-[11px] text-destructive" title={active.error}>
          {active.error}
        </div>
      ) : null}
      {active ? <PermissionBar tabId={active.id} /> : null}
      {active ? <PasswordOfferBar tabId={active.id} /> : null}
      {findOpen && active ? (
        <BrowserFindBar
          tabId={active.id}
          focusToken={findFocusToken}
          onClose={() => setFindOpen(false)}
        />
      ) : null}
      {annotating && active ? (
        <PageSketchBar
          tool={tool}
          shapeTool={shapeTool}
          color={color}
          width={strokeWidth}
          hasShapes={shapes.length > 0}
          canUndo={past.length > 0}
          canRedo={future.length > 0}
          adding={addingSketch}
          confirmDiscard={pendingDiscardAction !== null}
          onSelectTool={(next) => void selectTool(next)}
          onSelectShapeTool={setShapeTool}
          onSelectColor={setColor}
          onSelectWidth={setStrokeWidth}
          onUndo={undo}
          onRedo={redo}
          onClear={() => commitShapes([], shapes)}
          onAdd={() => void addSketchAnnotation()}
          onRequestClose={requestExitAnnotation}
          onConfirmDiscard={() => {
            const action = pendingDiscardAction;
            resetSketch();
            if (action === "close") exitAnnotation();
            else setTool("pick");
          }}
          onCancelDiscard={() => setPendingDiscardAction(null)}
        />
      ) : null}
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
      <BrowserPageHost
        tab={active}
        undocked={undocked}
        frozen={sketching}
        overlay={
          sketching ? (
            <PageSketchCanvas
              tool={tool}
              color={color}
              width={strokeWidth}
              shapes={shapes}
              drawing={drawing}
              textDraft={textDraft}
              svgRef={svgRef}
              onCommit={commitShapes}
              onDrawingChange={setDrawing}
              onTextDraftChange={setTextDraft}
              onCommitText={commitText}
            />
          ) : null
        }
        onOpen={submitAddress}
      />
      {inspectorTab && active ? (
        <div
          style={{ height: inspectorHeight }}
          className="flex shrink-0 flex-col border-t border-border/70 bg-panel"
        >
          <div
            role="separator"
            aria-orientation="horizontal"
            aria-label="Resize inspector"
            onPointerDown={startResizeInspector}
            className="h-1 shrink-0 cursor-row-resize transition-colors hover:bg-primary/40"
          />
          <div className="flex h-7 shrink-0 items-center gap-1 border-b border-border/60 px-2">
            <button
              type="button"
              role="tab"
              aria-selected={inspectorTab === "network"}
              onClick={() => setInspectorTab("network")}
              className={cn(
                "inline-flex h-5 cursor-pointer items-center gap-1 rounded px-2 text-[11px] transition-colors",
                inspectorTab === "network"
                  ? "bg-accent font-medium text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Network className="size-3" />
              Network
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={inspectorTab === "console"}
              onClick={() => setInspectorTab("console")}
              className={cn(
                "inline-flex h-5 cursor-pointer items-center gap-1 rounded px-2 text-[11px] transition-colors",
                inspectorTab === "console"
                  ? "bg-accent font-medium text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Terminal className="size-3" />
              Console
            </button>
            <span className="flex-1" />
            <button
              type="button"
              aria-label="Close inspector"
              title="Close inspector"
              onClick={() => setInspectorTab(null)}
              className="inline-flex size-5 cursor-pointer items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          </div>
          {inspectorTab === "network" ? (
            <NetworkPanel tabId={active.id} />
          ) : (
            <ConsolePanel tabId={active.id} />
          )}
        </div>
      ) : null}
      {active ? (
        <AnnotationTray
          tabId={active.id}
          projectId={projectId}
          notes={notes}
          onRemove={(id) => BrowserRemoveNote(active.id, id)}
          onClear={() => BrowserRemoveNote(active.id, "")}
          onSent={(sentIds) => {
            if (sentIds.length === notes.length) {
              void BrowserRemoveNote(active.id, "");
            } else {
              for (const id of sentIds) void BrowserRemoveNote(active.id, id);
            }
          }}
        />
      ) : null}
    </aside>
  );
}
