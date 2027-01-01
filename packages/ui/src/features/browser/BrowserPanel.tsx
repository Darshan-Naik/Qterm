import { useCallback, useEffect, useRef, useState } from "react";
import { Call } from "@/engine/runtime";
import { toast } from "sonner";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import {
  BrowserAddNote,
  BrowserNotes,
  BrowserRemoveNotes,
  BrowserStartPick,
  BrowserStopPick,
} from "../../../wailsjs/go/main/App";
import { registerFindHandler } from "@/lib/findController";
import { replaceTabId } from "@/lib/panelTabs";
import { currentScope, scopeKey } from "@/lib/sessions";
import { redockPanel } from "@/features/panels/undock";
import { uiStore, useUI } from "@/store/ui";
import { SaveLayout } from "../../../wailsjs/go/main/App";
import { AnnotationComposer } from "./AnnotationComposer";
import { AnnotationTray } from "./AnnotationTray";
import { BrowserFindBar } from "./BrowserFindBar";
import { PasswordOfferBar } from "@/features/browser-passwords";
import { BrowserInspector } from "./BrowserInspector";
import { BrowserPageHost } from "./BrowserPageHost";
import { BrowserProgressBar } from "./BrowserProgressBar";
import { BrowserToolbar } from "./BrowserToolbar";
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
import { navigateTab, openInBrowserTab, selectTab } from "./actions";
import { focusAddress } from "./addressFocus";
import { browserTabId, openBrowserTab, openNewBrowserTab } from "./open";
import { captureTabSnapshot, getCachedTabSnapshot } from "./snapshot";
import { activeTabOf, useBrowserTabs } from "./tabsStore";
import type { BrowserNote, BrowserNoteElement } from "./types";

type BrowserPanelProps = {
  embedded?: boolean;
  undocked?: boolean;
  paneId?: string;
  projectId: string;
  tabId?: string;
  panelTabId?: string;
  shown?: boolean;
  onClose?: () => void;
};

/** The built-in browser: toolbar, annotation studio, and the page laid over its body. */
export function BrowserPanel({
  embedded = false,
  undocked = false,
  paneId,
  projectId,
  tabId: propTabId,
  panelTabId: workspaceTabId,
  shown = true,
  onClose,
}: BrowserPanelProps) {
  const tabs = useBrowserTabs(projectId);
  const active = propTabId ? (tabs.find((t) => t.id === propTabId) ?? null) : activeTabOf(tabs);
  const activeId = active?.id ?? null;

  const focused = useUI((s) => !workspaceTabId || s.focusedSessionId === workspaceTabId);
  const currentActiveId = activeTabOf(tabs)?.id ?? null;
  useEffect(() => {
    if (shown && focused && propTabId && active && currentActiveId !== propTabId) {
      selectTab(propTabId);
    }
  }, [shown, focused, propTabId, active, currentActiveId]);

  const [findOpen, setFindOpen] = useState(false);
  const [findFocusToken, setFindFocusToken] = useState(0);
  const panelRef = useRef<HTMLElement>(null);
  const [annotatingTabId, setAnnotatingTabId] = useState<string | null>(null);
  const [picked, setPicked] = useState<{ tabId: string; element: BrowserNoteElement } | null>(null);
  const [notes, setNotes] = useState<BrowserNote[]>([]);
  const [inspecting, setInspecting] = useState(false);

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

  // One queue for the project's tabs, which outlives them.
  useEffect(() => {
    let current = true;
    const load = () =>
      void BrowserNotes(projectId ?? "").then((list) => {
        if (current) setNotes(((list as BrowserNote[] | null) ?? []).slice());
      });
    load();
    const off = EventsOn("browser:notes", (p: { projectId?: string }) => {
      if (scopeKey(p?.projectId ?? "") === scopeKey(projectId ?? "")) load();
    });
    return () => {
      current = false;
      off?.();
    };
  }, [projectId]);

  const blank = !!active && active.url === "about:blank" && !active.loading;
  useEffect(() => {
    if (blank && shown && activeId) focusAddress(activeId);
  }, [activeId, blank, shown]);

  useEffect(() => {
    setFindOpen(false);
    setPicked(null);
    resetSketch();
    setTool("pick");
    setAnnotatingTabId((cur) => (cur === activeId ? cur : null));
  }, [activeId, resetSketch]);

  // Keep native element picker synchronized with annotating + tool === "pick".
  useEffect(() => {
    if (!activeId || !shown || !annotating || tool !== "pick" || picked) return;
    let cancelled = false;
    void BrowserStartPick(activeId).catch((e) => {
      if (!cancelled) toast.error(errorText(e, "Couldn't start commenting"));
    });
    return () => {
      cancelled = true;
      void BrowserStopPick(activeId).catch(() => {});
    };
  }, [activeId, shown, annotating, tool, picked]);

  useEffect(() => {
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
      offPicked?.();
      offCancel?.();
    };
  }, [annotatingTabId]);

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

  useEffect(() => {
    if (!activeId || !shown) return;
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
        if (workspaceTabId) return uiStore.get().focusedSessionId === workspaceTabId;
        // When the native child webview holds focus, document.hasFocus() is false
        // on the host webview while the browser tab is focused.
        if (!document.hasFocus()) return true;
        return false;
      },
    );
  }, [activeId, shown, undocked, workspaceTabId]);

  if (!projectId) return null;

  const submitAddress = (input: string) => {
    if (active) {
      void navigateTab(active.id, input);
      return;
    }
    void openInBrowserTab(projectId, input).then((created) => {
      if (!created?.id) return;
      if (workspaceTabId) {
        const nextId = browserTabId(projectId, created.id);
        const s = uiStore.get();
        if (s.splitTree) {
          const nextTree = replaceTabId(s.splitTree, workspaceTabId, nextId);
          uiStore.set({
            splitTree: nextTree,
            focusedSessionId: s.focusedSessionId === workspaceTabId ? nextId : s.focusedSessionId,
          });
          void SaveLayout(currentScope(), nextTree as never);
          return;
        }
        openBrowserTab(projectId, created.id);
        return;
      }
      selectTab(created.id);
    });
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
    if (onClose) onClose();
    else if (undocked) void redockPanel("browser");
  };

  const composer = picked && picked.tabId === activeId ? picked : null;

  return (
    <aside
      ref={panelRef}
      data-browser-panel=""
      className={
        embedded
          ? "@container/browser flex h-full min-h-0 w-full flex-col bg-panel text-foreground"
          : "@container/browser flex h-full w-[320px] shrink-0 flex-col border-r border-border bg-panel text-foreground"
      }
      onKeyDown={(e) => {
        const mod = e.metaKey || e.ctrlKey;
        if (mod && e.key.toLowerCase() === "f" && active) {
          e.preventDefault();
          setFindOpen(true);
          setFindFocusToken((n) => n + 1);
        } else if (mod && e.key.toLowerCase() === "l") {
          e.preventDefault();
          focusAddress(activeId ?? undefined);
        }
      }}
    >
      <BrowserToolbar
        tab={active}
        shown={shown}
        annotating={annotating}
        inspecting={inspecting}
        undocked={undocked}
        onSubmit={submitAddress}
        onNewTab={() => void openNewBrowserTab(projectId)}
        onFind={() => {
          setFindOpen(true);
          setFindFocusToken((n) => n + 1);
        }}
        onAnnotate={toggleAnnotate}
        onInspect={() => setInspecting((on) => !on)}
        onCloseBrowser={closeBrowser}
      />
      <BrowserProgressBar loading={!!active?.loading} progress={active?.progress ?? 0} />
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
        paneId={paneId}
        undocked={undocked}
        shown={shown}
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
      {inspecting && active ? <BrowserInspector tabId={active.id} shown={shown} onClose={() => setInspecting(false)} /> : null}
      <AnnotationTray
        tabId={activeId}
        projectId={projectId}
        notes={notes}
        onRemove={(id) => void BrowserRemoveNotes(projectId, [id])}
        onClear={() => void BrowserRemoveNotes(projectId, [])}
        onSent={(sentIds) => void BrowserRemoveNotes(projectId, sentIds)}
      />
    </aside>
  );
}
