import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Plus, SquareTerminal } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { useDragResize } from "@/hooks/useDragResize";
import { useLayoutSlide } from "@/hooks/useLayoutSlide";
import { fade, move, quick } from "@/lib/motion";
import { useNarrow } from "@/lib/narrow";
import { projectAccent } from "@/lib/projectColors";
import { isUnbound } from "@/lib/sessions";
import {
  closeTerminalDrawer,
  drawerLayout,
  drawerTerminalsForScope,
  followDrawerFocus,
  frontDrawerPane,
  resolveTerminalDrawerScope,
  setTerminalDrawerHeight,
  shouldAutoCloseTerminalDrawer,
  terminalDrawerMaxHeight,
  TERMINAL_DRAWER_MIN_HEIGHT,
} from "@/lib/terminalPanel";
import { cn } from "@/lib/utils";
import { collectSessionIds, useUI, type SessionInfo } from "@/store/ui";
import { DrawerActions } from "./drawer/DrawerActions";
import { DrawerGroup } from "./drawer/DrawerGroup";
import { DrawerGroups } from "./drawer/DrawerGroups";
import { boxStyle } from "./drawer/groupBoxes";
import { TerminalRail } from "./drawer/TerminalRail";
import { newTerminalIn } from "./drawer/drawerCommands";
import { railShown } from "./drawer/railShown";
import { useTabDrag } from "./drawer/useTabDrag";
import { useDrawerHeight, windowHeight } from "./drawer/useDrawerHeight";

/** The bottom panel: terminals of the project in front, in groups that split it any way. On a phone it lies over the workspace whole. */
export function TerminalDrawer() {
  const open = useUI((s) => s.terminalDrawerOpen);
  const height = useDrawerHeight();
  const narrow = useNarrow();
  const railOpen = railShown.useValue();
  const paneId = useUI((s) => s.terminalDrawerPaneId);
  const layouts = useUI((s) => s.terminalDrawerLayouts);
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

  const layout = useMemo(
    () => drawerLayout({ sessions, sessionAgents, terminalDrawerLayouts: layouts }, scope),
    [sessions, sessionAgents, layouts, scope]
  );
  const openTabs = useMemo(() => collectSessionIds(layout), [layout]);

  useEffect(() => {
    if (open && layout) followDrawerFocus(layout);
  }, [open, layout]);

  const terminalById = useMemo(() => {
    const map = new Map<string, SessionInfo>();
    for (const t of scopeTerminals) map.set(t.id, t);
    return map;
  }, [scopeTerminals]);

  const scopeProject = useMemo(
    () => (!isUnbound(scope) ? projects.find((p) => p.id === scope) : undefined),
    [scope, projects]
  );
  const accentColor = scopeProject?.color ? projectAccent(scopeProject.color) : undefined;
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

  const drag = useTabDrag(scope);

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

  const actions = (
    <DrawerActions scope={scope} hasClosed={scopeTerminals.length > openTabs.length} forcedRail={forcedRail} />
  );

  return (
    <AnimatePresence initial={false}>
      {open ? (
        <motion.div
          key="terminal-drawer"
          initial={narrow ? fade.initial : { height: 0, opacity: 0 }}
          animate={narrow ? { opacity: 1 } : { height, opacity: 1 }}
          exit={narrow ? { opacity: 0 } : { height: 0, opacity: 0 }}
          transition={resizing ? { duration: 0 } : narrow ? quick : move}
          onAnimationStart={resizing ? undefined : slide.start}
          onAnimationComplete={slide.end}
          className="shrink-0 overflow-hidden narrow:absolute narrow:inset-0 narrow:z-30"
        >
          {/* Kept at its open height across the slide so shells aren't resized to a few rows on the way. */}
          <section
            aria-label="Terminal panel"
            data-terminal-drawer=""
            className="relative flex shrink-0 flex-col border-t border-border bg-panel"
            style={{ height: narrow ? "100%" : height }}
          >
            {/* Top resize handle (invisible 6px hit target straddling the top hairline border). */}
            <div
              role="separator"
              aria-orientation="horizontal"
              aria-label="Resize terminal panel"
              onPointerDown={onResizePointerDown}
              className="group/resize narrow:hidden absolute -top-[3px] left-0 right-0 z-20 h-[6px] cursor-row-resize"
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
                {layout ? (
                  <DrawerGroups layout={layout} scope={scope}>
                    {({ pane, box }) => (
                      <DrawerGroup
                        key={pane.id}
                        pane={pane}
                        scope={scope}
                        terminals={terminalById}
                        focused={focusedPaneId === pane.id}
                        color={accentColor}
                        renamingId={renaming?.surface === "tab" ? renaming.id : null}
                        onRename={(id) => setRenaming(id ? { id, surface: "tab" } : null)}
                        drag={drag}
                        style={boxStyle(box)}
                      >
                        {box.top === 0 && box.left + box.width > 0.999 ? actions : null}
                      </DrawerGroup>
                    )}
                  </DrawerGroups>
                ) : (
                  <>
                    <div className="flex h-[35px] narrow:h-10 shrink-0 justify-end bg-rail shadow-[inset_0_-1px_0_var(--border)]">{actions}</div>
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
                      className="min-h-0 flex-1 py-4"
                    />
                  </>
                )}
              </div>

              {showRail ? (
                <TerminalRail
                  terminals={scopeTerminals}
                  activeId={frontDrawerPane(layout, paneId)?.sessionId ?? null}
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
