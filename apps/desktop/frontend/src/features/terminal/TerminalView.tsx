import { useEffect, useRef, useState, type DragEvent } from "react";
import {
  ArrowDown,
  ClipboardCopy,
  ClipboardPaste,
  Columns2,
  ExternalLink,
  Link2,
  RotateCw,
  Rows2,
  Search,
  TextSelect,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import {
  ResizeSession,
  SessionManager,
  SetFocusedSession,
  WriteSession,
} from "../../../wailsjs/go/main/App";
import { splitFocused } from "@/app/splitActions";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { TREE_MOVE_MIME, readTreeMove, treeMovePath } from "@/features/files/fileTreeDnd";
import { ManagedBar } from "@/features/managed";
import type { SessionManagerInfo } from "@/features/chat/types";
import { TERMINAL_DROP_ATTR, useProjectDropsHere } from "@/features/sidebar/projectDrag";
import { dismissExclusiveMenus } from "@/hooks/useExclusiveMenu";
import { TAKES_FILES } from "@/lib/fileDrop";
import { triggerAppFind } from "@/lib/findController";
import { TerminalShortcuts } from "@/lib/menuShortcuts";
import { isLayoutSliding, onLayoutSlideEnd } from "@/lib/layoutSlide";
import { dismissSessionComplete } from "@/lib/sessionAnim";
import { isSessionDrag } from "@/lib/sessionDrag";
import { formatDroppedPaths } from "@/lib/shellQuote";
import { shortcutLabelFor } from "@/lib/shortcuts";
import { isTerminalDrawerPaneId } from "@/lib/terminalDrawerState";
import { splitDrawerTerminal } from "@/lib/terminalPanel";
import { cn } from "@/lib/utils";
import { UI_ZOOM_DEFAULT } from "@/store/defaults";
import { uiStore, useUI } from "@/store/ui";
import { openTerminalLink } from "./openTerminalLink";
import { attachTerminal, detachTerminal, restartTerminal, updateTerminalFontSize } from "./sessionTerminals";
import {
  clearTerminalBuffer,
  copyTerminalSelection,
  focusTerminal,
  getHoveredTerminalLink,
  hasTerminalSelection,
  isTerminalExited,
  isTerminalScrolledUp,
  onTerminalExitState,
  onTerminalScrolledUp,
  pasteIntoTerminal,
  scrollTerminalToBottom,
  selectAllTerminal,
} from "./terminalEntries";
import { TerminalFindBar } from "./TerminalFindBar";

/**
 * The app is zoomed with CSS `zoom` on #root, which xterm's mouse -> cell math
 * can't see (pointer px are zoomed, cell size isn't), so selection lands on the
 * wrong cells. The host below cancels that zoom; the terminal is zoomed by
 * font size instead, which xterm measures correctly.
 */
const scaledFontSize = (fontSize: number, uiZoom: number) =>
  Math.round(fontSize * (uiZoom / UI_ZOOM_DEFAULT) * 10) / 10;

export function TerminalView({ sessionId, paneId }: { sessionId: string; paneId: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const fontSize = useUI((s) => s.fontSize);
  const uiZoom = useUI((s) => s.uiZoom);
  const keybindings = useUI((s) => s.keybindings);
  const termFontSize = scaledFontSize(fontSize, uiZoom);
  const isFocusedPane = useUI((s) => s.focusedPaneId === paneId);
  const findOpen = useUI((s) => s.terminalFindOpen && s.focusedSessionId === sessionId);
  const [manager, setManager] = useState<SessionManagerInfo | null>(null);
  const [hasSelection, setHasSelection] = useState(false);
  const [hoveredLink, setHoveredLink] = useState<string | null>(null);
  const [exited, setExited] = useState(() => isTerminalExited(sessionId));
  const [restarting, setRestarting] = useState(false);
  const [scrolledUp, setScrolledUp] = useState(() => isTerminalScrolledUp(sessionId));
  const mountedFontRef = useRef(termFontSize);
  const isDrawer = isTerminalDrawerPaneId(paneId);
  const projectOver = useProjectDropsHere(sessionId);

  useEffect(() => {
    setExited(isTerminalExited(sessionId));
    setRestarting(false);
    setScrolledUp(isTerminalScrolledUp(sessionId));
    const offExit = onTerminalExitState(sessionId, (nextExited) => {
      setExited(nextExited);
      if (!nextExited) setRestarting(false);
    });
    const offScroll = onTerminalScrolledUp(sessionId, setScrolledUp);
    return () => {
      offExit();
      offScroll();
    };
  }, [sessionId]);

  useEffect(() => {
    let cancelled = false;
    setManager(null);
    void SessionManager(sessionId)
      .then((m) => {
        if (!cancelled) setManager(m ? (m as SessionManagerInfo) : null);
      })
      .catch(() => {
        if (!cancelled) setManager(null);
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    mountedFontRef.current = termFontSize;
    const entry = attachTerminal(sessionId, host, { fontSize: termFontSize });

    let resizeTimer = 0;
    const fit = () => {
      entry.fit.fit();
      // Fit immediately for crisp local layout; debounce PTY resize IPC.
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        void ResizeSession(sessionId, entry.term.cols, entry.term.rows);
      }, 80);
    };
    // A panel sliding beside it would reflow the buffer at every width on the way.
    let waiting = false;
    const ro = new ResizeObserver(() => {
      waiting = isLayoutSliding();
      if (!waiting) fit();
    });
    ro.observe(host);
    const offSlide = onLayoutSlideEnd(() => {
      if (waiting) fit();
      waiting = false;
    });

    return () => {
      window.clearTimeout(resizeTimer);
      ro.disconnect();
      offSlide();
      detachTerminal(sessionId, host);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  useEffect(() => {
    if (mountedFontRef.current === termFontSize) return;
    mountedFontRef.current = termFontSize;
    const raf = requestAnimationFrame(() => {
      updateTerminalFontSize(sessionId, termFontSize);
    });
    return () => cancelAnimationFrame(raf);
  }, [termFontSize, sessionId]);

  // A tab's terminal takes the keyboard as any tab does (lib/panelFocus); one in
  // the bottom panel, and one whose search just closed, take it here.
  const findWasOpen = useRef(findOpen);
  useEffect(() => {
    const closedFind = findWasOpen.current && !findOpen;
    findWasOpen.current = findOpen;
    if (isFocusedPane && !findOpen && (isDrawer || closedFind)) focusTerminal(sessionId);
  }, [isFocusedPane, sessionId, findOpen, isDrawer]);

  const ensureFocus = () => {
    const cur = uiStore.get();
    if (cur.focusedPaneId !== paneId || cur.focusedSessionId !== sessionId) {
      uiStore.set({ focusedPaneId: paneId, focusedSessionId: sessionId });
      void SetFocusedSession(sessionId);
    }
    dismissSessionComplete(sessionId);
  };

  const handlePaste = async () => {
    if (manager?.readOnly) return;
    try {
      const text = await navigator.clipboard?.readText();
      if (text) pasteIntoTerminal(sessionId, text);
      focusTerminal(sessionId);
    } catch {
      toast.error("Could not read clipboard");
    }
  };

  const handleFind = () => {
    ensureFocus();
    triggerAppFind({ dedupMs: 0 });
  };

  const handleRestart = async () => {
    if (manager?.readOnly || restarting) return;
    setRestarting(true);
    try {
      await restartTerminal(sessionId);
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Could not restart terminal"));
    } finally {
      setRestarting(false);
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (isSessionDrag(e) || manager?.readOnly) return;
    const types = e.dataTransfer?.types;
    if (!types?.includes(TREE_MOVE_MIME) && !types?.includes("text/plain")) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "copy";
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    if (isSessionDrag(e) || manager?.readOnly) return;
    const treeMove = readTreeMove(e);
    if (treeMove) {
      e.preventDefault();
      e.stopPropagation();
      const absPath = treeMovePath(treeMove, uiStore.get().projects);
      ensureFocus();
      focusTerminal(sessionId);
      void WriteSession(sessionId, formatDroppedPaths([absPath]));
      return;
    }

    const plain = e.dataTransfer?.getData("text/plain")?.trim();
    if (!plain || plain.startsWith("qterm-session:")) return;
    e.preventDefault();
    e.stopPropagation();
    ensureFocus();
    focusTerminal(sessionId);
    if (plain.startsWith("file://")) {
      let decoded = plain.replace(/^file:\/\//, "");
      try {
        decoded = decodeURIComponent(decoded);
      } catch {
        // keep raw path if malformed escape
      }
      void WriteSession(sessionId, formatDroppedPaths([decoded]));
      return;
    }
    pasteIntoTerminal(sessionId, plain);
  };

  return (
    <div
      data-session-id={sessionId}
      {...(manager?.readOnly ? null : { [TERMINAL_DROP_ATTR]: sessionId })}
      {...TAKES_FILES}
      className="relative flex h-full w-full min-h-0 min-w-0 flex-col overflow-hidden bg-panel"
      onMouseDown={ensureFocus}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      {projectOver ? (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 z-30 bg-primary/5 ring-2 ring-inset ring-primary/40"
        />
      ) : null}
      <ContextMenu
        onOpenChange={(open) => {
          if (open) {
            dismissExclusiveMenus();
            setHasSelection(hasTerminalSelection(sessionId));
            setHoveredLink(getHoveredTerminalLink(sessionId));
          }
        }}
      >
        <ContextMenuTrigger asChild>
          <div className="relative min-h-0 flex-1 overflow-hidden pb-2.5 pl-2.5 pr-1 pt-0">
            {findOpen ? <TerminalFindBar sessionId={sessionId} /> : null}
            <div
              ref={hostRef}
              className="absolute bottom-2.5 left-2.5 right-1 top-0 bg-panel"
              style={{ zoom: 100 / uiZoom }}
            />
            {scrolledUp ? (
              <button
                type="button"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={() => scrollTerminalToBottom(sessionId)}
                className={cn(
                  "absolute right-3 z-20 inline-flex cursor-pointer items-center gap-1 rounded-full border border-border bg-popover/95 px-2.5 py-1 text-meta font-medium text-foreground shadow-md backdrop-blur transition-colors hover:bg-accent",
                  exited ? "bottom-12" : "bottom-3"
                )}
              >
                <ArrowDown className="size-3" />
                Scroll to bottom
              </button>
            ) : null}
            {exited ? (
              <div
                role="status"
                onMouseDown={(e) => e.stopPropagation()}
                className="absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2.5 rounded-md border border-border bg-popover/95 px-3 py-1.5 text-xs text-muted-foreground shadow-md backdrop-blur"
              >
                <span>Process exited</span>
                {!manager?.readOnly ? (
                  <button
                    type="button"
                    disabled={restarting}
                    onClick={() => void handleRestart()}
                    className="inline-flex cursor-pointer items-center gap-1 rounded bg-primary px-2 py-0.5 text-meta font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    <RotateCw className={cn("size-3", restarting && "animate-spin")} />
                    Restart
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent
          className="min-w-[12rem]"
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            if (!uiStore.get().terminalFindOpen) focusTerminal(sessionId);
          }}
        >
          {hoveredLink ? (
            <>
              <ContextMenuItem
                onSelect={() => openTerminalLink(new MouseEvent("click"), hoveredLink)}
              >
                <ExternalLink className="size-3.5 opacity-70" />
                Open link
              </ContextMenuItem>
              <ContextMenuItem
                onSelect={() => {
                  void navigator.clipboard?.writeText(hoveredLink).then(
                    () => toast.message("Link copied"),
                    () => toast.error("Could not copy link"),
                  );
                }}
              >
                <Link2 className="size-3.5 opacity-70" />
                Copy link
              </ContextMenuItem>
              <ContextMenuSeparator />
            </>
          ) : null}
          <ContextMenuItem
            shortcut="⌘C"
            disabled={!hasSelection}
            onSelect={() => {
              copyTerminalSelection(sessionId);
            }}
          >
            <ClipboardCopy className="size-3.5 opacity-70" />
            Copy
          </ContextMenuItem>
          <ContextMenuItem
            shortcut="⌘V"
            disabled={Boolean(manager?.readOnly)}
            onSelect={() => void handlePaste()}
          >
            <ClipboardPaste className="size-3.5 opacity-70" />
            Paste
          </ContextMenuItem>
          <ContextMenuItem
            shortcut="⌘A"
            onSelect={() => {
              selectAllTerminal(sessionId);
            }}
          >
            <TextSelect className="size-3.5 opacity-70" />
            Select All
          </ContextMenuItem>
          <ContextMenuItem
            shortcut={shortcutLabelFor("findInTerminal", keybindings)}
            onSelect={handleFind}
          >
            <Search className="size-3.5 opacity-70" />
            Find
          </ContextMenuItem>
          <ContextMenuItem
            shortcut="⌘K"
            onSelect={() => {
              clearTerminalBuffer(sessionId);
            }}
          >
            <Trash2 className="size-3.5 opacity-70" />
            Clear
          </ContextMenuItem>
          <ContextMenuItem
            disabled={Boolean(manager?.readOnly) || restarting}
            onSelect={() => {
              void handleRestart();
            }}
          >
            <RotateCw className="size-3.5 opacity-70" />
            Restart terminal
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem
            shortcut={isDrawer ? undefined : TerminalShortcuts.splitRight.label}
            onSelect={() => {
              ensureFocus();
              if (isDrawer) {
                void splitDrawerTerminal().catch((e) =>
                  toast.error(
                    String((e as { message?: string })?.message || e || "Could not split terminal")
                  )
                );
              } else {
                void splitFocused("horizontal");
              }
            }}
          >
            <Columns2 className="size-3.5 opacity-70" />
            Split Right
          </ContextMenuItem>
          {!isDrawer ? (
            <ContextMenuItem
              shortcut={TerminalShortcuts.splitDown.label}
              onSelect={() => {
                ensureFocus();
                void splitFocused("vertical");
              }}
            >
              <Rows2 className="size-3.5 opacity-70" />
              Split Down
            </ContextMenuItem>
          ) : null}
        </ContextMenuContent>
      </ContextMenu>
      {manager ? (
        <div className="shrink-0 px-2.5 pb-2.5">
          <ManagedBar
            manager={manager}
            sessionId={sessionId}
            note={manager.readOnly ? undefined : "Type only if the agent is waiting on a prompt."}
          />
        </div>
      ) : null}
    </div>
  );
}
