import type { ReactNode } from "react";
import {
  Archive,
  ClipboardCopy,
  ExternalLink,
  GitFork,
  MessageSquare,
  Pencil,
  Pin,
  PinOff,
  RotateCw,
  SquareSplitHorizontal,
  SquareSplitVertical,
  Terminal,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { splitFocused } from "@/app/splitActions";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { HandoffContextSubmenu } from "@/features/handoff";
import { isNewChatTab } from "@/features/new-chat/newChatTab";
import { parsePanelTab } from "@/lib/panelTabs";
import { isWorkspaceTab } from "@/lib/workspaceTabs";
import { undockSession } from "@/features/panels";
import { restartTerminal } from "@/features/terminal/sessionTerminals";
import { dismissExclusiveMenus } from "@/hooks/useExclusiveMenu";
import { TerminalShortcuts } from "@/lib/menuShortcuts";
import { requestDeleteSession } from "@/lib/panes";
import { archiveSession, forkSession } from "@/lib/sessionArchive";
import { toggleSessionPin } from "@/lib/sessionPin";
import { uiStore, useUI } from "@/store/ui";
import { CopyLastCommandOutput } from "../../../wailsjs/go/main/App";
import { PanelTabMenu } from "./PanelTabMenu";
import { requestSessionRename } from "./PaneTitle";
import { SplitTabItems } from "./SplitTabItems";
import { TabCloseItems, type TabStrip } from "./TabCloseItems";
import { TabPlaceItems } from "./TabPlaceItems";
import { switchSessionView } from "./switchSessionView";
import { useSessionViewLocked } from "./viewLock";

const NONE_PINNED: ReadonlySet<string> = new Set();

export function PaneContextMenu({
  paneId,
  sessionId,
  strip = { ids: [sessionId], pinned: NONE_PINNED },
  onOpenChange,
  children,
}: {
  paneId: string;
  sessionId: string;
  /** The tabs beside it; left out where there is no strip (the title bar). */
  strip?: TabStrip;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
}) {
  const sessions = useUI((s) => s.sessions);
  const session = sessions.find((x) => x.id === sessionId);
  const pinned = !!session?.pinned;
  const isChat = session?.view === "chat";
  const canHandOff = !!(session?.kind === "agent" || session?.adapterId || session?.agentCli);
  const viewLocked = useSessionViewLocked(sessionId);

  const startRename = () => {
    window.setTimeout(() => requestSessionRename(sessionId), 30);
  };

  const newTerminalBeside = (direction: "horizontal" | "vertical") => {
    uiStore.set({ focusedPaneId: paneId, focusedSessionId: sessionId });
    void splitFocused(direction);
  };

  const handleOpenChange = (open: boolean) => {
    if (open) dismissExclusiveMenus();
    onOpenChange?.(open);
  };

  const panelTab = parsePanelTab(sessionId);
  if (panelTab) {
    return (
      <PanelTabMenu
        tabId={sessionId}
        tab={panelTab}
        paneId={paneId}
        strip={strip}
        onOpenChange={handleOpenChange}
      >
        {children}
      </PanelTabMenu>
    );
  }

  if (isNewChatTab(sessionId) || isWorkspaceTab(sessionId)) {
    return (
      <ContextMenu onOpenChange={handleOpenChange}>
        <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
        <ContextMenuContent className="min-w-[13rem]" onCloseAutoFocus={(e) => e.preventDefault()}>
          {isNewChatTab(sessionId) ? null : (
            <>
              <TabPlaceItems paneId={paneId} tabId={sessionId} strip={strip} />
              <ContextMenuSeparator />
            </>
          )}
          <TabCloseItems paneId={paneId} tabId={sessionId} strip={strip} />
        </ContextMenuContent>
      </ContextMenu>
    );
  }

  return (
    <ContextMenu onOpenChange={handleOpenChange}>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent
        className="min-w-[13rem]"
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        {!viewLocked && !session?.botId ? (
          <ContextMenuItem
            shortcut={TerminalShortcuts.rename.label}
            onClick={startRename}
          >
            <Pencil className="size-3.5" />
            Rename
          </ContextMenuItem>
        ) : null}
        {canHandOff && !viewLocked ? (
          <ContextMenuItem onClick={() => void switchSessionView(sessionId, isChat ? "cli" : "chat")}>
            {isChat ? (
              <Terminal className="size-3.5" />
            ) : (
              <MessageSquare className="size-3.5" />
            )}
            {isChat ? "Open as CLI" : "Open as chat"}
          </ContextMenuItem>
        ) : null}
        <ContextMenuItem onClick={() => void toggleSessionPin(sessionId)}>
          {pinned ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />}
          {pinned ? "Unpin session" : "Pin session"}
        </ContextMenuItem>
        {!isChat ? (
          <>
            <ContextMenuItem
              shortcut={TerminalShortcuts.copyLastOutput.label}
              onClick={() => {
                void CopyLastCommandOutput(sessionId).then(
                  () => toast.message("Copied last command output"),
                  (e) => toast.error(String((e as { message?: string })?.message || e || "No command output yet")),
                );
              }}
            >
              <ClipboardCopy className="size-3.5" />
              Copy last output
            </ContextMenuItem>
            <ContextMenuItem
              onClick={() => {
                void restartTerminal(sessionId).catch((e) =>
                  toast.error(
                    String((e as { message?: string })?.message || e || "Could not restart terminal"),
                  ),
                );
              }}
            >
              <RotateCw className="size-3.5" />
              Restart terminal
            </ContextMenuItem>
          </>
        ) : null}
        {canHandOff ? (
          <>
            <ContextMenuItem onClick={() => void forkSession(sessionId)}>
              <GitFork className="size-3.5" />
              Fork session
            </ContextMenuItem>
            <HandoffContextSubmenu sourceId={sessionId} />
          </>
        ) : null}
        <ContextMenuItem onClick={() => void undockSession(sessionId)}>
          <ExternalLink className="size-3.5" />
          Open in new window
        </ContextMenuItem>
        <ContextMenuSeparator />
        <SplitTabItems paneId={paneId} tabId={sessionId} />
        <ContextMenuItem shortcut={TerminalShortcuts.splitRight.label} onClick={() => newTerminalBeside("horizontal")}>
          <SquareSplitHorizontal className="size-3.5" />
          New terminal to the right
        </ContextMenuItem>
        <ContextMenuItem shortcut={TerminalShortcuts.splitDown.label} onClick={() => newTerminalBeside("vertical")}>
          <SquareSplitVertical className="size-3.5" />
          New terminal below
        </ContextMenuItem>
        <ContextMenuSeparator />
        <TabCloseItems paneId={paneId} tabId={sessionId} strip={strip} />
        <ContextMenuSeparator />
        <ContextMenuItem onClick={() => void archiveSession(sessionId)}>
          <Archive className="size-3.5" />
          Archive
        </ContextMenuItem>
        <ContextMenuItem
          shortcut={TerminalShortcuts.delete.label}
          tone="danger"
          onClick={() => requestDeleteSession(sessionId)}
        >
          <Trash2 className="size-3.5" />
          Delete
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
