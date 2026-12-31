import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Plus, SquareTerminal, X } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { IconButton } from "@/components/ui/icon-button";
import { useDragResize } from "@/hooks/useDragResize";
import { useLayoutSlide } from "@/hooks/useLayoutSlide";
import { readDeviceNumber, writeDevice } from "@/lib/deviceStore";
import { beginDragResize, endDragResize } from "@/lib/dragResize";
import { move } from "@/lib/motion";
import { projectAccent } from "@/lib/projectColors";
import { isUnbound } from "@/lib/sessions";
import {
  clampTerminalDrawerSplitRatio,
  closeDrawerSplit,
  closeTerminalDrawer,
  drawerTerminalsForScope,
  isTerminalDrawerPaneId,
  openDrawerTabIds,
  resolveActiveDrawerTabId,
  resolveDrawerSplitId,
  resolveTerminalDrawerScope,
  selectDrawerTerminal,
  setTerminalDrawerHeight,
  shouldAutoCloseTerminalDrawer,
  terminalDrawerMaxHeight,
  TERMINAL_DRAWER_MIN_HEIGHT,
  TERMINAL_DRAWER_PANE_ID,
  TERMINAL_DRAWER_SPLIT_DEFAULT_RATIO,
  TERMINAL_DRAWER_SPLIT_PANE_ID,
  TERMINAL_DRAWER_SPLIT_RATIO_KEY,
} from "@/lib/terminalPanel";
import { viewportRect } from "@/lib/viewportRect";
import { cn } from "@/lib/utils";
import { useUI, type SessionInfo } from "@/store/ui";
import { onStripKeyDown, useTabStrip } from "@/features/panes/useTabStrip";
import { DrawerActions } from "./drawer/DrawerActions";
import { DrawerTab } from "./drawer/DrawerTab";
import { TerminalIcon } from "./drawer/TerminalIcon";
import { TerminalRail } from "./drawer/TerminalRail";
import { newTerminalIn } from "./drawer/drawerCommands";
import { railShown } from "./drawer/railShown";
import { useTabDrag } from "./drawer/useTabDrag";
import { useDrawerHeight, windowHeight } from "./drawer/useDrawerHeight";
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
  const height = useDrawerHeight();
  const railOpen = railShown.useValue();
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
  const accentColor = scopeProject?.color ? projectAccent(scopeProject.color) : undefined;
  const drawerFocused = isTerminalDrawerPaneId(focusedPaneId);
  const primaryFocused = focusedPaneId === TERMINAL_DRAWER_PANE_ID;
  const splitFocused = focusedPaneId === TERMINAL_DRAWER_SPLIT_PANE_ID;

  // Show the right-hand rail when the user opened it, or automatically while
  // every tab is closed and parked terminals still exist in this scope.
  const forcedRail = openTabs.length === 0 && scopeTerminals.length > 0;
  const showRail = railOpen || forcedRail;

  const [renaming, setRenaming] = useState<{ id: string; surface: "tab" | "rail" } | null>(null);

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

  const stripRef = useRef<HTMLDivElement>(null);
  useTabStrip(stripRef, open ? openTabs.join(" ") : "", activeId ?? "");
  const { mark, onDragStart } = useTabDrag(scope);

  const slide = useLayoutSlide();
  // Top-edge resize drag (rAF-throttled; persists only on drag end).
  const heightRef = useRef(height);
  heightRef.current = height;
  const { onPointerDown: onResizePointerDown, resizing } = useDragResize({
    axis: "y",
    direction: -1,
    min: TERMINAL_DRAWER_MIN_HEIGHT,
    max: () => terminalDrawerMaxHeight(windowHeight()),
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

  return (
    <AnimatePresence initial={false}>
      {open ? (
        <motion.div
          key="terminal-drawer"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height, opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={resizing ? { duration: 0 } : move}
          onAnimationStart={resizing ? undefined : slide.start}
          onAnimationComplete={slide.end}
          className="shrink-0 overflow-hidden"
        >
          {/* Kept at its open height across the slide so shells aren't resized to a few rows on the way. */}
          <section
            aria-label="Terminal panel"
            data-terminal-drawer=""
            className="relative flex shrink-0 flex-col border-t border-border bg-panel"
            style={{ height }}
          >
            {/* Top resize handle (invisible 6px hit target straddling the top hairline border). */}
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
              {/* Left: open terminal tabs + right-end controls + live terminal viewport */}
              <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-panel">
                <div className="flex h-[35px] shrink-0 select-none items-stretch bg-rail shadow-[inset_0_-1px_0_var(--border)]">
                  <div
                    ref={stripRef}
                    role="tablist"
                    aria-label="Terminals"
                    onKeyDown={onStripKeyDown}
                    className="flex min-w-0 flex-1 items-stretch overflow-x-auto [scrollbar-width:none]"
                  >
                    {openTabs.map((tabId, index) => {
                      const session = terminalById.get(tabId);
                      if (!session) return null;
                      const front = tabId === activeId;
                      const split = tabId === splitId;
                      const lit = (front && primaryFocused) || (split && splitFocused);
                      const color =
                        accentColor ?? ((front || split) && drawerFocused ? "var(--primary)" : undefined);
                      return (
                        <DrawerTab
                          key={tabId}
                          terminal={session}
                          scope={scope}
                          index={index}
                          count={openTabs.length}
                          front={front}
                          split={split}
                          lit={lit}
                          color={color}
                          renaming={renaming?.id === tabId && renaming.surface === "tab"}
                          onRename={(on) => setRenaming(on ? { id: tabId, surface: "tab" } : null)}
                          dropPlace={mark?.id === tabId ? mark.place : undefined}
                          onDragStart={onDragStart}
                        />
                      );
                    })}
                  </div>
                  <DrawerActions
                    scope={scope}
                    hasClosed={scopeTerminals.length > openTabs.length}
                    forcedRail={forcedRail}
                  />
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
                            className="relative flex h-6 shrink-0 select-none items-center justify-between gap-1.5 border-b border-border/60 bg-rail/60 px-2 text-meta"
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
                              <TerminalIcon id={splitId} className="size-3 shrink-0 opacity-70" />
                              <span className="truncate">{splitSession.name}</span>
                            </div>
                            <IconButton
                              label="Close split"
                              onMouseDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                closeDrawerSplit();
                              }}
                            >
                              <X />
                            </IconButton>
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
                    <EmptyState
                      icon={SquareTerminal}
                      title={scopeTerminals.length > 0 ? "No open tabs" : "No terminals yet"}
                      description={
                        scopeTerminals.length > 0
                          ? "Pick a terminal on the right, or start a new one."
                          : "Start a shell in this project."
                      }
                      actions={[
                        {
                          id: "new",
                          label: "New terminal",
                          icon: Plus,
                          primary: true,
                          onClick: () => newTerminalIn(scope),
                        },
                      ]}
                      className="py-4"
                    />
                  )}
                </div>
              </div>

              {showRail ? (
                <TerminalRail
                  terminals={scopeTerminals}
                  activeId={activeId}
                  openTabs={openTabs}
                  renamingId={renaming?.surface === "rail" ? renaming.id : null}
                  onRename={(id) => setRenaming(id ? { id, surface: "rail" } : null)}
                />
              ) : null}
            </div>
          </section>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
