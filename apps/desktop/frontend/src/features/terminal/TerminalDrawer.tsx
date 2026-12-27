import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ChevronDown,
  ChevronsRight,
  Columns2,
  Layers,
  Pencil,
  Plus,
  SquareTerminal,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useDragResize } from "@/hooks/useDragResize";
import { useLayoutSlide } from "@/hooks/useLayoutSlide";
import { readDeviceNumber, writeDevice } from "@/lib/deviceStore";
import { beginDragResize, endDragResize } from "@/lib/dragResize";
import { MOTION_EASE, MOTION_SPRING_PILL } from "@/lib/motion";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { WithTooltip } from "@/components/ui/tooltip";
import { projectAccent } from "@/lib/projectColors";
import { isUnbound } from "@/lib/sessions";
import {
  clampTerminalDrawerSplitRatio,
  closeAllTerminalDrawerTabs,
  closeDrawerSplit,
  closeOtherTerminalDrawerTabs,
  closeTerminalDrawer,
  closeTerminalDrawerTab,
  closeTerminalDrawerTabsToRight,
  createDrawerTerminal,
  deleteDrawerTerminal,
  drawerTerminalsForScope,
  isTerminalDrawerPaneId,
  openDrawerTabIds,
  resolveActiveDrawerTabId,
  resolveDrawerSplitId,
  resolveTerminalDrawerScope,
  selectDrawerTerminal,
  setTerminalDrawerHeight,
  shouldAutoCloseTerminalDrawer,
  splitDrawerTerminal,
  TERMINAL_DRAWER_PANE_ID,
  TERMINAL_DRAWER_SPLIT_DEFAULT_RATIO,
  TERMINAL_DRAWER_SPLIT_PANE_ID,
  TERMINAL_DRAWER_SPLIT_RATIO_KEY,
} from "@/lib/terminalPanel";
import { renameSession } from "@/lib/sessionRename";
import { viewportRect } from "@/lib/viewportRect";
import { cn } from "@/lib/utils";
import { useUI, type SessionInfo } from "@/store/ui";
import { TerminalView } from "./TerminalView";

function loadSplitRatio(): number {
  return clampTerminalDrawerSplitRatio(
    readDeviceNumber(TERMINAL_DRAWER_SPLIT_RATIO_KEY, TERMINAL_DRAWER_SPLIT_DEFAULT_RATIO)
  );
}

function saveSplitRatio(ratio: number) {
  writeDevice(TERMINAL_DRAWER_SPLIT_RATIO_KEY, String(ratio));
}

export function TerminalDrawer() {
  const open = useUI((s) => s.terminalDrawerOpen);
  const height = useUI((s) => s.terminalDrawerHeight);
  const activeIdState = useUI((s) => s.terminalDrawerActiveId);
  const splitIdState = useUI((s) => s.terminalDrawerSplitId ?? null);
  const tabsByScope = useUI((s) => s.terminalDrawerTabsByScope);
  const sessions = useUI((s) => s.sessions);
  const sessionAgents = useUI((s) => s.sessionAgents);
  const projects = useUI((s) => s.projects);
  const focusedSessionId = useUI((s) => s.focusedSessionId);
  const focusedPaneId = useUI((s) => s.focusedPaneId);
  const activeScope = useUI((s) => s.activeScope);

  const scope = useMemo(
    () => resolveTerminalDrawerScope({ sessions, focusedSessionId, activeScope, projects }),
    [sessions, focusedSessionId, activeScope, projects]
  );

  const scopeTerminals = useMemo(
    () => drawerTerminalsForScope({ sessions, sessionAgents }, scope),
    [sessions, sessionAgents, scope]
  );

  const openTabs = useMemo(
    () => openDrawerTabIds({ sessions, sessionAgents, terminalDrawerTabsByScope: tabsByScope }, scope),
    [sessions, sessionAgents, tabsByScope, scope]
  );

  const activeId = useMemo(
    () => resolveActiveDrawerTabId(openTabs, activeIdState),
    [openTabs, activeIdState]
  );

  const terminalById = useMemo(() => {
    const map = new Map<string, SessionInfo>();
    for (const t of scopeTerminals) map.set(t.id, t);
    return map;
  }, [scopeTerminals]);

  const splitId = useMemo(
    () =>
      resolveDrawerSplitId({
        activeId,
        splitId: splitIdState,
        scopeTerminalIds: scopeTerminals.map((t) => t.id),
      }),
    [activeId, splitIdState, scopeTerminals]
  );
  const splitSession = splitId ? terminalById.get(splitId) ?? null : null;

  const scopeProject = useMemo(
    () => (!isUnbound(scope) ? projects.find((p) => p.id === scope) : undefined),
    [scope, projects]
  );
  const accentColor = scopeProject?.color ? projectAccent(scopeProject.color) : null;
  const drawerFocused = isTerminalDrawerPaneId(focusedPaneId);
  const primaryFocused = focusedPaneId === TERMINAL_DRAWER_PANE_ID;
  const splitFocused = focusedPaneId === TERMINAL_DRAWER_SPLIT_PANE_ID;

  // Inline rename state shared by rail rows and double-clicked tabs.
  const [renaming, setRenaming] = useState<{ id: string; surface: "tab" | "rail" } | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const renameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!renaming) return;
    requestAnimationFrame(() => {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    });
  }, [renaming]);

  // Auto-close when switching to a project with no panel terminals, or when the last terminal exits.
  const prevCountRef = useRef<{ scope: string; count: number }>({
    scope,
    count: scopeTerminals.length,
  });
  useEffect(() => {
    const prev = prevCountRef.current;
    const count = scopeTerminals.length;
    prevCountRef.current = { scope, count };
    if (
      shouldAutoCloseTerminalDrawer({
        open,
        prevScope: prev.scope,
        prevCount: prev.count,
        scope,
        count,
      })
    ) {
      closeTerminalDrawer();
    }
  }, [scope, scopeTerminals.length, open]);

  const slide = useLayoutSlide();
  // Top-edge resize drag (rAF-throttled; persists only on drag end).
  const heightRef = useRef(height);
  heightRef.current = height;
  const { onPointerDown: onResizePointerDown, resizing } = useDragResize({
    axis: "y",
    direction: -1,
    min: 140,
    max: () => (typeof window !== "undefined" ? Math.max(140, Math.round(window.innerHeight * 0.7)) : 720),
    getValue: () => heightRef.current,
    onChange: (nextH) => setTerminalDrawerHeight(nextH, false),
    onEnd: (finalH) => setTerminalDrawerHeight(finalH, true),
  });

  // Side-by-side split divider drag (rAF-throttled with cached container bounds).
  const [splitRatio, setSplitRatio] = useState<number>(loadSplitRatio);
  const [splitResizing, setSplitResizing] = useState(false);
  const splitContainerRef = useRef<HTMLDivElement>(null);
  const splitRatioRef = useRef(splitRatio);
  splitRatioRef.current = splitRatio;
  const splitDragRef = useRef<{ left: number; width: number; raf: number; latest: number } | null>(null);

  useEffect(() => {
    return () => {
      const drag = splitDragRef.current;
      if (drag) {
        if (drag.raf) cancelAnimationFrame(drag.raf);
        splitDragRef.current = null;
        endDragResize();
      }
    };
  }, []);

  const onSplitPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const container = splitContainerRef.current;
    const rect = container ? viewportRect(container) : null;
    if (!rect || rect.width <= 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    splitDragRef.current = {
      left: rect.left,
      width: rect.width,
      raf: 0,
      latest: splitRatioRef.current,
    };
    beginDragResize("col-resize");
    setSplitResizing(true);
  };

  const onSplitPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = splitDragRef.current;
    if (!drag) return;
    drag.latest = clampTerminalDrawerSplitRatio((e.clientX - drag.left) / drag.width);
    if (!drag.raf) {
      drag.raf = requestAnimationFrame(() => {
        if (!splitDragRef.current) return;
        splitDragRef.current.raf = 0;
        setSplitRatio(splitDragRef.current.latest);
      });
    }
  };

  const onSplitPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = splitDragRef.current;
    if (!drag) return;
    if (drag.raf) cancelAnimationFrame(drag.raf);
    splitDragRef.current = null;
    endDragResize();
    setSplitResizing(false);
    setSplitRatio(drag.latest);
    saveSplitRatio(drag.latest);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore release errors
    }
  };

  const startRename = (session: SessionInfo, surface: "tab" | "rail") => {
    setRenaming({ id: session.id, surface });
    setRenameDraft(session.name);
  };

  const commitRename = async () => {
    const target = renaming;
    if (!target) return;
    setRenaming(null);
    await renameSession(target.id, renameDraft);
  };

  const handleCreate = () => {
    void createDrawerTerminal(scope).catch((e) =>
      toast.error(String((e as { message?: string })?.message || e || "Could not create terminal"))
    );
  };

  const handleSplit = () => {
    void splitDrawerTerminal(scope).catch((e) =>
      toast.error(String((e as { message?: string })?.message || e || "Could not split terminal"))
    );
  };

  const handleDelete = (id: string) => {
    if (renaming?.id === id) setRenaming(null);
    void deleteDrawerTerminal(id).catch((e) =>
      toast.error(String((e as { message?: string })?.message || e || "Could not delete terminal"))
    );
  };

  return (
    <AnimatePresence initial={false}>
      {open ? (
        <motion.div
          key="terminal-drawer"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height, opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={resizing ? { duration: 0 } : { duration: 0.2, ease: MOTION_EASE }}
          onAnimationStart={resizing ? undefined : slide.start}
          onAnimationComplete={slide.end}
          className="shrink-0 overflow-hidden"
        >
          <section
            aria-label="Terminal panel"
            className="relative flex shrink-0 flex-col border-t border-border bg-panel"
            style={{ height }}
          >
      {/* Top resize handle (invisible 5px hit target straddling the top hairline border). */}
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize terminal panel"
        onPointerDown={onResizePointerDown}
        className="group/resize absolute -top-[3px] left-0 right-0 z-20 h-[6px] cursor-row-resize"
      >
        <div
          className={cn(
            "mx-auto mt-[2px] h-[2px] w-full transition-colors",
            resizing ? "bg-primary/70" : "bg-transparent group-hover/resize:bg-primary/45"
          )}
        />
      </div>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left: open terminal tabs + live terminal viewport */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-panel">
          <div className="flex h-[35px] shrink-0 select-none items-stretch bg-rail shadow-[inset_0_-1px_0_var(--border)]">
            <div className="flex min-w-0 flex-1 items-stretch overflow-x-auto [scrollbar-width:none]">
              {openTabs.map((tabId, index) => {
                const session = terminalById.get(tabId);
                if (!session) return null;
                const isActive = tabId === activeId;
                const isSplitTab = tabId === splitId;
                const isVisibleTab = isActive || isSplitTab;
                const isTabFocused =
                  (isActive && primaryFocused) || (isSplitTab && splitFocused);
                const isRenamingTab = renaming?.id === tabId && renaming.surface === "tab";
                const topAccent = accentColor
                  ? isTabFocused
                    ? accentColor
                    : isVisibleTab
                      ? `color-mix(in oklab, ${accentColor} 55%, transparent)`
                      : `color-mix(in oklab, ${accentColor} 20%, transparent)`
                  : isTabFocused
                    ? "var(--primary)"
                    : isVisibleTab && drawerFocused
                      ? "color-mix(in oklab, var(--primary) 45%, transparent)"
                      : "transparent";

                return (
                  <ContextMenu key={tabId}>
                    <ContextMenuTrigger asChild>
                      <div
                        role="tab"
                        aria-selected={isActive}
                        title={session.name}
                        onClick={() => selectDrawerTerminal(tabId)}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          startRename(session, "tab");
                        }}
                        onMouseDown={(e) => {
                          if (e.button === 1) {
                            e.preventDefault();
                            closeTerminalDrawerTab(tabId);
                          }
                        }}
                        className={cn(
                          "group/dtab relative flex min-w-[96px] max-w-[200px] shrink-0 cursor-pointer items-center gap-2 border-r border-border px-2.5 text-[12px] transition-colors",
                          index === 0 && "border-l-0",
                          isVisibleTab
                            ? "bg-panel text-foreground"
                            : "text-muted-foreground hover:bg-muted/30 hover:text-foreground/90"
                        )}
                      >
                        <span
                          aria-hidden
                          className="pointer-events-none absolute inset-x-0 top-0 h-[2px] transition-colors"
                          style={{ backgroundColor: topAccent }}
                        />
                        <SquareTerminal className="size-3.5 shrink-0 opacity-70" />
                        {isRenamingTab ? (
                          <input
                            ref={renameInputRef}
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onBlur={() => void commitRename()}
                            onClick={(e) => e.stopPropagation()}
                            onKeyDown={(e) => {
                              e.stopPropagation();
                              if (e.key === "Enter") {
                                e.preventDefault();
                                void commitRename();
                              } else if (e.key === "Escape") {
                                e.preventDefault();
                                setRenaming(null);
                              }
                            }}
                            className="min-w-0 flex-1 rounded border border-primary/50 bg-background px-1 py-0 text-[12px] text-foreground outline-none focus:border-primary"
                          />
                        ) : (
                          <span className="min-w-0 flex-1 truncate">{session.name}</span>
                        )}
                        <WithTooltip label="Close tab">
                          <button
                            type="button"
                            aria-label={`Close ${session.name} tab`}
                            onClick={(e) => {
                              e.stopPropagation();
                              closeTerminalDrawerTab(tabId);
                            }}
                            onMouseDown={(e) => e.stopPropagation()}
                            className={cn(
                              "flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted-foreground transition-opacity hover:bg-muted/80 hover:text-foreground",
                              isActive
                                ? "opacity-75 hover:opacity-100"
                                : "opacity-0 group-hover/dtab:opacity-75 hover:!opacity-100"
                            )}
                          >
                            <X className="size-3" />
                          </button>
                        </WithTooltip>
                      </div>
                    </ContextMenuTrigger>
                    <ContextMenuContent className="min-w-[11rem]">
                      <ContextMenuItem onClick={handleCreate}>
                        <Plus className="size-3.5 opacity-70" />
                        New terminal
                      </ContextMenuItem>
                      <ContextMenuItem onClick={handleSplit}>
                        <Columns2 className="size-3.5 opacity-70" />
                        Split right
                      </ContextMenuItem>
                      <ContextMenuItem onClick={() => startRename(session, "tab")}>
                        <Pencil className="size-3.5 opacity-70" />
                        Rename terminal
                      </ContextMenuItem>
                      <ContextMenuSeparator />
                      <ContextMenuItem onClick={() => closeTerminalDrawerTab(tabId)}>
                        <X className="size-3.5 opacity-70" />
                        Close tab
                      </ContextMenuItem>
                      <ContextMenuItem
                        disabled={openTabs.length <= 1}
                        onClick={() => closeOtherTerminalDrawerTabs(tabId)}
                      >
                        <XCircle className="size-3.5 opacity-70" />
                        Close other tabs
                      </ContextMenuItem>
                      <ContextMenuItem
                        disabled={index >= openTabs.length - 1}
                        onClick={() => closeTerminalDrawerTabsToRight(tabId)}
                      >
                        <ChevronsRight className="size-3.5 opacity-70" />
                        Close tabs to the right
                      </ContextMenuItem>
                      <ContextMenuItem
                        disabled={openTabs.length === 0}
                        onClick={() => closeAllTerminalDrawerTabs(scope)}
                      >
                        <Layers className="size-3.5 opacity-70" />
                        Close all tabs
                      </ContextMenuItem>
                      <ContextMenuSeparator />
                      <ContextMenuItem
                        className="text-destructive focus:bg-destructive/10 focus:text-destructive"
                        onClick={() => handleDelete(tabId)}
                      >
                        <Trash2 className="size-3.5 opacity-70" />
                        Delete terminal
                      </ContextMenuItem>
                    </ContextMenuContent>
                  </ContextMenu>
                );
              })}

              <WithTooltip label="New terminal">
                <button
                  type="button"
                  aria-label="New terminal"
                  onClick={handleCreate}
                  className="flex h-full w-8 shrink-0 cursor-pointer items-center justify-center text-muted-foreground transition-colors hover:bg-accent/50 hover:text-foreground"
                >
                  <Plus className="size-3.5" />
                </button>
              </WithTooltip>
            </div>
            <div className="flex shrink-0 items-center border-l border-border/60 px-1">
              <WithTooltip label="Split terminal">
                <button
                  type="button"
                  aria-label="Split terminal"
                  onClick={handleSplit}
                  className="inline-flex size-6 cursor-pointer items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground"
                >
                  <Columns2 className="size-3.5" />
                </button>
              </WithTooltip>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-hidden">
            {activeId && terminalById.has(activeId) ? (
              splitId && splitSession ? (
                <div
                  ref={splitContainerRef}
                  className="flex h-full min-h-0 w-full overflow-hidden"
                >
                  <div
                    className="flex min-h-0 min-w-0 flex-none flex-col overflow-hidden"
                    style={{ flexBasis: `${splitRatio * 100}%` }}
                  >
                    <TerminalView
                      key={activeId}
                      sessionId={activeId}
                      paneId={TERMINAL_DRAWER_PANE_ID}
                    />
                  </div>
                  <div
                    role="separator"
                    aria-orientation="vertical"
                    aria-label="Resize split terminal"
                    onPointerDown={onSplitPointerDown}
                    onPointerMove={onSplitPointerMove}
                    onPointerUp={onSplitPointerUp}
                    onPointerCancel={onSplitPointerUp}
                    onDoubleClick={() => {
                      setSplitRatio(TERMINAL_DRAWER_SPLIT_DEFAULT_RATIO);
                      saveSplitRatio(TERMINAL_DRAWER_SPLIT_DEFAULT_RATIO);
                    }}
                    className="group/split relative z-10 -mx-[2px] w-[5px] shrink-0 cursor-col-resize"
                  >
                    <div
                      className={cn(
                        "mx-auto h-full w-[1px] transition-colors",
                        splitResizing
                          ? "w-[2px] bg-primary/70"
                          : "bg-border group-hover/split:w-[2px] group-hover/split:bg-primary/50"
                      )}
                    />
                  </div>
                  <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-panel">
                    <div
                      onMouseDown={() => selectDrawerTerminal(splitId)}
                      className="relative flex h-6 shrink-0 select-none items-center justify-between gap-1.5 border-b border-border/60 bg-rail/60 px-2 text-[11px]"
                    >
                      <span
                        aria-hidden
                        className="pointer-events-none absolute inset-x-0 top-0 h-[2px] transition-colors"
                        style={{
                          backgroundColor: splitFocused
                            ? accentColor || "var(--primary)"
                            : "transparent",
                        }}
                      />
                      <div
                        className={cn(
                          "flex min-w-0 items-center gap-1.5",
                          splitFocused ? "text-foreground" : "text-muted-foreground"
                        )}
                      >
                        <SquareTerminal className="size-3 shrink-0 opacity-70" />
                        <span className="truncate">{splitSession.name}</span>
                      </div>
                      <WithTooltip label="Close split">
                        <button
                          type="button"
                          aria-label="Close split"
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            closeDrawerSplit();
                          }}
                          className="inline-flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                        >
                          <X className="size-3" />
                        </button>
                      </WithTooltip>
                    </div>
                    <div className="min-h-0 flex-1 overflow-hidden">
                      <TerminalView
                        key={splitId}
                        sessionId={splitId}
                        paneId={TERMINAL_DRAWER_SPLIT_PANE_ID}
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <TerminalView
                  key={activeId}
                  sessionId={activeId}
                  paneId={TERMINAL_DRAWER_PANE_ID}
                />
              )
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-xs text-muted-foreground">
                <span>
                  {scopeTerminals.length > 0
                    ? "Select a terminal on the right or start a new one."
                    : "No terminals in this project yet."}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="h-7 gap-1.5 text-xs"
                  onClick={handleCreate}
                >
                  <Plus className="size-3.5" />
                  New terminal
                </Button>
              </div>
            )}
          </div>
        </div>

        {/* Right: terminal list rail with create, rename, delete, and hide */}
        <aside className="flex h-full w-44 shrink-0 flex-col border-l border-border bg-sidebar/70">
          <div className="flex h-[35px] shrink-0 items-center justify-between border-b border-border px-2.5">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Terminals
            </span>
            <div className="flex items-center gap-0.5">
              <WithTooltip label="Split terminal">
                <button
                  type="button"
                  aria-label="Split terminal"
                  onClick={handleSplit}
                  className="inline-flex size-5 cursor-pointer items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                >
                  <Columns2 className="size-3" />
                </button>
              </WithTooltip>
              <WithTooltip label="New terminal">
                <button
                  type="button"
                  aria-label="New terminal"
                  onClick={handleCreate}
                  className="inline-flex size-5 cursor-pointer items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                >
                  <Plus className="size-3.5" />
                </button>
              </WithTooltip>
              <WithTooltip label="Hide terminal panel">
                <button
                  type="button"
                  aria-label="Hide terminal panel"
                  onClick={closeTerminalDrawer}
                  className="inline-flex size-5 cursor-pointer items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                >
                  <ChevronDown className="size-3.5" />
                </button>
              </WithTooltip>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-1.5 py-1.5">
            {scopeTerminals.length === 0 ? (
              <div className="px-2 py-3 text-center text-[11px] text-muted-foreground">
                No terminals.
              </div>
            ) : (
              <ul className="flex flex-col gap-0.5">
                {scopeTerminals.map((terminal) => {
                  const isActive = terminal.id === activeId;
                  const isOpenTab = openTabs.includes(terminal.id);
                  const isRenamingRail =
                    renaming?.id === terminal.id && renaming.surface === "rail";

                  return (
                    <li
                      key={terminal.id}
                      className={cn(
                        "group/term relative flex items-center gap-1.5 rounded px-1.5 py-1 text-xs transition-colors",
                        isActive
                          ? "text-accent-foreground"
                          : isOpenTab
                            ? "text-foreground/85 hover:bg-accent/45"
                            : "text-muted-foreground hover:bg-accent/45 hover:text-foreground/90"
                      )}
                    >
                      {isActive ? (
                        <motion.span
                          layoutId="terminal-drawer-rail-active"
                          aria-hidden
                          transition={MOTION_SPRING_PILL}
                          className="pointer-events-none absolute inset-0 rounded bg-accent"
                        />
                      ) : null}
                      <SquareTerminal className="relative z-[1] size-3 shrink-0 opacity-70" />
                      {isRenamingRail ? (
                        <input
                          ref={renameInputRef}
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onBlur={() => void commitRename()}
                          onKeyDown={(e) => {
                            e.stopPropagation();
                            if (e.key === "Enter") {
                              e.preventDefault();
                              void commitRename();
                            } else if (e.key === "Escape") {
                              e.preventDefault();
                              setRenaming(null);
                            }
                          }}
                          className="relative z-[1] min-w-0 flex-1 rounded border border-primary/50 bg-background px-1 py-0 text-xs text-foreground outline-none focus:border-primary"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => selectDrawerTerminal(terminal.id)}
                          onDoubleClick={() => startRename(terminal, "rail")}
                          className="relative z-[1] min-w-0 flex-1 cursor-pointer truncate text-left"
                          title={terminal.name}
                        >
                          {terminal.name}
                        </button>
                      )}
                      {!isRenamingRail ? (
                        <div className="relative z-[1] flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover/term:opacity-100">
                          <WithTooltip label="Rename terminal">
                            <button
                              type="button"
                              aria-label={`Rename ${terminal.name}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                startRename(terminal, "rail");
                              }}
                              className="inline-flex size-4 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
                            >
                              <Pencil className="size-2.5" />
                            </button>
                          </WithTooltip>
                          <WithTooltip label="Delete terminal">
                            <button
                              type="button"
                              aria-label={`Delete ${terminal.name}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDelete(terminal.id);
                              }}
                              className="inline-flex size-4 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-destructive/20 hover:text-destructive"
                            >
                              <Trash2 className="size-2.5" />
                            </button>
                          </WithTooltip>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </aside>
      </div>
    </section>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
