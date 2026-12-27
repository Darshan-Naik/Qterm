import type { ReactNode } from "react";
import {
  Archive,
  ClipboardCopy,
  Columns2,
  ExternalLink,
  GitFork,
  MessageSquare,
  Pencil,
  Pin,
  RotateCw,
  Rows2,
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
import { cn } from "@/lib/utils";
import { uiStore, useUI } from "@/store/ui";
import { CopyLastCommandOutput } from "../../../wailsjs/go/main/App";
import { PanelTabMenu } from "./PanelTabMenu";
import { requestSessionRename } from "./PaneTitle";
import { TabCloseItems } from "./TabCloseItems";
import { switchSessionView } from "./switchSessionView";
import { useSessionViewLocked } from "./viewLock";

export function PaneContextMenu({
  paneId,
  sessionId,
  tabIndex = 0,
  tabCount = 1,
  onOpenChange,
  children,
}: {
  paneId: string;
  sessionId: string;
  tabIndex?: number;
  tabCount?: number;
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
        tabIndex={tabIndex}
        tabCount={tabCount}
        onOpenChange={handleOpenChange}
      >
        {children}
      </PanelTabMenu>
    );
  }

  // The New tab and orchestrator or automation tabs aren't sessions: they only close.
  if (isNewChatTab(sessionId) || isWorkspaceTab(sessionId)) {
    return (
      <ContextMenu onOpenChange={handleOpenChange}>
        <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
        <ContextMenuContent className="min-w-[13rem]" onCloseAutoFocus={(e) => e.preventDefault()}>
          <TabCloseItems paneId={paneId} tabId={sessionId} tabIndex={tabIndex} tabCount={tabCount} />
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
        <ContextMenuItem
          shortcut={TerminalShortcuts.rename.label}
          onClick={startRename}
        >
          <Pencil className="size-3.5 opacity-70" />
          Rename…
        </ContextMenuItem>
        {canHandOff && !viewLocked ? (
          <ContextMenuItem onClick={() => void switchSessionView(sessionId, isChat ? "cli" : "chat")}>
            {isChat ? (
              <Terminal className="size-3.5 opacity-70" />
            ) : (
              <MessageSquare className="size-3.5 opacity-70" />
            )}
            {isChat ? "Switch to terminal" : "Switch to chat"}
          </ContextMenuItem>
        ) : null}
        <ContextMenuItem onClick={() => void toggleSessionPin(sessionId)}>
          <Pin className={cn("size-3.5 opacity-70", pinned && "fill-current")} />
          {pinned ? "Unpin session" : "Pin session"}
        </ContextMenuItem>
        <ContextMenuItem
          shortcut={TerminalShortcuts.copyLastOutput.label}
          onClick={() => {
            void CopyLastCommandOutput(sessionId).then(
              () => toast.message("Copied last command output"),
              (e) => toast.error(String((e as { message?: string })?.message || e || "No command output yet")),
            );
          }}
        >
          <ClipboardCopy className="size-3.5 opacity-70" />
          Copy last output
        </ContextMenuItem>
        {!isChat ? (
          <ContextMenuItem
            onClick={() => {
              void restartTerminal(sessionId).catch((e) =>
                toast.error(
                  String((e as { message?: string })?.message || e || "Could not restart terminal"),
                ),
              );
            }}
          >
            <RotateCw className="size-3.5 opacity-70" />
            Restart terminal
          </ContextMenuItem>
        ) : null}
        {canHandOff ? (
          <>
            <ContextMenuItem onClick={() => void forkSession(sessionId)}>
              <GitFork className="size-3.5 opacity-70" />
              Fork session
            </ContextMenuItem>
            <HandoffContextSubmenu sourceId={sessionId} />
          </>
        ) : null}
        <ContextMenuItem onClick={() => void undockSession(sessionId)}>
          <ExternalLink className="size-3.5 opacity-70" />
          Open in window
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem
          shortcut={TerminalShortcuts.splitRight.label}
          onClick={() => {
            uiStore.set({ focusedPaneId: paneId, focusedSessionId: sessionId });
            void splitFocused("horizontal");
          }}
        >
          <Columns2 className="size-3.5 opacity-70" />
          Split right
        </ContextMenuItem>
        <ContextMenuItem
          shortcut={TerminalShortcuts.splitDown.label}
          onClick={() => {
            uiStore.set({ focusedPaneId: paneId, focusedSessionId: sessionId });
            void splitFocused("vertical");
          }}
        >
          <Rows2 className="size-3.5 opacity-70" />
          Split down
        </ContextMenuItem>
        <ContextMenuSeparator />
        <TabCloseItems paneId={paneId} tabId={sessionId} tabIndex={tabIndex} tabCount={tabCount} />
        <ContextMenuSeparator />
        <ContextMenuItem onClick={() => void archiveSession(sessionId)}>
          <Archive className="size-3.5 opacity-70" />
          Archive
        </ContextMenuItem>
        <ContextMenuItem
          shortcut={TerminalShortcuts.delete.label}
          className="text-destructive focus:bg-destructive/10 focus:text-destructive"
          onClick={() => requestDeleteSession(sessionId)}
        >
          <Trash2 className="size-3.5 opacity-70" />
          Delete
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
