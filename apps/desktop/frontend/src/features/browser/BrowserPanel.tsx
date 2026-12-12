import { useCallback, useEffect, useRef, useState } from "react";
import { Call } from "@wailsio/runtime";
import { toast } from "sonner";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import {
  BrowserAddNote,
  BrowserNotes,
  BrowserRemoveNote,
  BrowserStartPick,
  BrowserStopPick,
} from "../../../wailsjs/go/main/App";
import { projectAccent } from "@/lib/projectColors";
import { isUnbound } from "@/lib/sessions";
import { redockPanel } from "@/features/panels";
import { useUI } from "@/store/ui";
import { AnnotationComposer } from "./AnnotationComposer";
import { AnnotationTray } from "./AnnotationTray";
import { BrowserFindBar } from "./BrowserFindBar";
import { BrowserPageHost } from "./BrowserPageHost";
import { BrowserProgressBar } from "./BrowserProgressBar";
import { BrowserTabStrip } from "./BrowserTabStrip";
import { BrowserToolbar } from "./BrowserToolbar";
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
  const [focusToken, setFocusToken] = useState(0);
  const [annotatingTabId, setAnnotatingTabId] = useState<string | null>(null);
  const [picked, setPicked] = useState<{ tabId: string; element: BrowserNoteElement } | null>(null);
  const [notes, setNotes] = useState<BrowserNote[]>([]);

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

  const composer = picked && picked.tabId === activeId ? picked : null;

  return (
    <aside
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
      <BrowserToolbar
        tab={active}
        picking={annotating}
        focusToken={focusToken}
        undocked={undocked}
        onSubmit={submitAddress}
        onNewTab={handleNewTab}
        onFind={() => setFindOpen(true)}
        onTogglePick={toggleAnnotate}
        onCloseBrowser={closeBrowser}
      />
      <BrowserProgressBar loading={!!active?.loading} progress={active?.progress ?? 0} />
      {active?.error && !active.loading ? (
        <div className="shrink-0 truncate px-3 py-1 text-[11px] text-destructive" title={active.error}>
          {active.error}
        </div>
      ) : null}
      {findOpen && active ? <BrowserFindBar tabId={active.id} onClose={() => setFindOpen(false)} /> : null}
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
