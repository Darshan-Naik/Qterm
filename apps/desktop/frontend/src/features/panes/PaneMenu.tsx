import {
  MoreHorizontal,
  Columns2,
  Rows2,
  X,
  Trash2,
  Pencil,
  Pin,
  ClipboardCopy,
  Archive,
  ArrowRightLeft,
  GitFork,
} from "lucide-react";
import { closePane, requestDeleteSession } from "@/lib/panes";
import { archiveSession, forkSession, openHandoffTray } from "@/lib/sessionArchive";
import { toggleSessionPin } from "@/lib/sessionPin";
import { TerminalShortcuts } from "@/lib/menuShortcuts";
import { persistUIPrefs, uiStore, useUI } from "@/store/ui";
import { splitFocused } from "@/app/splitActions";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { useMenuTooltipGate } from "@/hooks/useMenuTooltipGate";
import { requestSessionRename } from "./PaneTitle";
import { CopyLastCommandOutput } from "../../../wailsjs/go/main/App";
import { toast } from "sonner";
import { chromeReveal } from "./chromeReveal";

export function PaneMenu({
  paneId,
  sessionId,
  open,
  onOpenChange,
  always = false,
}: {
  paneId: string;
  sessionId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  always?: boolean;
}) {
  const session = useUI((s) => s.sessions.find((x) => x.id === sessionId));
  const pinned = !!session?.pinned;
  const canHandOff = !!(session?.kind === "agent" || session?.adapterId || session?.agentCli);
  const { suppressTip, suppressTipAfterMenuClose, tipTriggerProps } = useMenuTooltipGate();

  const renameInSidebar = () => {
    if (!uiStore.get().sidebarOpen) {
      uiStore.set({ sidebarOpen: true });
      void persistUIPrefs();
    }
    // Wait for the dropdown to close and release focus, then start rename.
    window.setTimeout(() => requestSessionRename(sessionId), 60);
  };

  return (
    <DropdownMenu
      modal={false}
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) suppressTipAfterMenuClose();
      }}
    >
      <WithTooltip label="Pane menu" disabled={open || suppressTip}>
        <DropdownMenuTrigger asChild>
          <Button
            size="icon"
            variant="ghost"
            className={cn(
              "size-6 shrink-0 text-muted-foreground titlebar-no-drag transition-[opacity,background-color,color]",
              "hover:bg-accent hover:text-foreground",
              chromeReveal(always),
              open && "!opacity-100 bg-accent text-foreground"
            )}
            {...tipTriggerProps}
          >
            <MoreHorizontal className="size-3.5" />
          </Button>
        </DropdownMenuTrigger>
      </WithTooltip>
      <DropdownMenuContent
        align="end"
        className="min-w-[13rem]"
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        <DropdownMenuItem
          shortcut={TerminalShortcuts.rename.label}
          onClick={renameInSidebar}
        >
          <Pencil className="size-3.5 opacity-70" />
          Rename…
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => void toggleSessionPin(sessionId)}>
          <Pin className={cn("size-3.5 opacity-70", pinned && "fill-current")} />
          {pinned ? "Unpin terminal" : "Pin terminal"}
        </DropdownMenuItem>
        <DropdownMenuItem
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
        </DropdownMenuItem>
        {canHandOff ? (
          <>
            <DropdownMenuItem onClick={() => void forkSession(sessionId)}>
              <GitFork className="size-3.5 opacity-70" />
              Fork session
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => openHandoffTray(sessionId)}>
              <ArrowRightLeft className="size-3.5 opacity-70" />
              Hand off…
            </DropdownMenuItem>
          </>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          shortcut={TerminalShortcuts.splitRight.label}
          onClick={() => {
            uiStore.set({ focusedPaneId: paneId, focusedSessionId: sessionId });
            void splitFocused("horizontal");
          }}
        >
          <Columns2 className="size-3.5 opacity-70" />
          Split right
        </DropdownMenuItem>
        <DropdownMenuItem
          shortcut={TerminalShortcuts.splitDown.label}
          onClick={() => {
            uiStore.set({ focusedPaneId: paneId, focusedSessionId: sessionId });
            void splitFocused("vertical");
          }}
        >
          <Rows2 className="size-3.5 opacity-70" />
          Split down
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          shortcut={TerminalShortcuts.close.label}
          onClick={() => void closePane(paneId)}
        >
          <X className="size-3.5 opacity-70" />
          Close
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => void archiveSession(sessionId)}>
          <Archive className="size-3.5 opacity-70" />
          Archive
        </DropdownMenuItem>
        <DropdownMenuItem
          shortcut={TerminalShortcuts.delete.label}
          className="text-destructive focus:bg-destructive/10 focus:text-destructive"
          onClick={() => requestDeleteSession(sessionId)}
        >
          <Trash2 className="size-3.5 opacity-70" />
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
