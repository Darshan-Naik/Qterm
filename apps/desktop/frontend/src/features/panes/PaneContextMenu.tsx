import type { ReactNode } from "react";
import {
  Archive,
  ArrowRightLeft,
  ClipboardCopy,
  Columns2,
  ExternalLink,
  GitFork,
  MessageSquare,
  Pencil,
  Pin,
  Rows2,
  Terminal,
  Trash2,
  X,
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
import { undockSession } from "@/features/panels";
import { dismissExclusiveMenus } from "@/hooks/useExclusiveMenu";
import { TerminalShortcuts } from "@/lib/menuShortcuts";
import { closePane, requestDeleteSession } from "@/lib/panes";
import { archiveSession, forkSession, openHandoffTray } from "@/lib/sessionArchive";
import { toggleSessionPin } from "@/lib/sessionPin";
import { cn } from "@/lib/utils";
import { uiStore, useUI } from "@/store/ui";
import { CopyLastCommandOutput } from "../../../wailsjs/go/main/App";
import { requestSessionRename } from "./PaneTitle";
import { switchSessionView } from "./switchSessionView";
import { useSessionViewLocked } from "./viewLock";

export function PaneContextMenu({
  paneId,
  sessionId,
  onOpenChange,
  children,
}: {
  paneId: string;
  sessionId: string;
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

  return (
    <ContextMenu
      onOpenChange={(open) => {
        if (open) dismissExclusiveMenus();
        onOpenChange?.(open);
      }}
    >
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
        {canHandOff ? (
          <>
            <ContextMenuItem onClick={() => void forkSession(sessionId)}>
              <GitFork className="size-3.5 opacity-70" />
              Fork session
            </ContextMenuItem>
            <ContextMenuItem onClick={() => openHandoffTray(sessionId)}>
              <ArrowRightLeft className="size-3.5 opacity-70" />
              Hand off…
            </ContextMenuItem>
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
        <ContextMenuItem
          shortcut={TerminalShortcuts.close.label}
          onClick={() => void closePane(paneId)}
        >
          <X className="size-3.5 opacity-70" />
          Close pane
        </ContextMenuItem>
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
