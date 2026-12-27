import { useState, type ReactNode } from "react";
import { AppWindow, Columns2, Copy, ExternalLink, History, Pin, PinOff, Rows2, UserRound } from "lucide-react";
import { toast } from "sonner";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { toggleLineBlame, useLineBlameEnabled } from "@/features/files/fileBlamePref";
import { FileHistoryDialog } from "@/features/files/FileHistoryButton";
import { resolveFileGitTarget, resolveFileTabAbsPath, togglePanelTabPin } from "@/features/files/open";
import { undockTab } from "@/features/panels/moveTab";
import type { PanelTab } from "@/lib/panelTabs";
import { dropSessionOnPane } from "@/lib/sessionDrag";
import { useUI } from "@/store/ui";
import { FsReveal } from "../../../wailsjs/go/main/App";
import { TabCloseItems } from "./TabCloseItems";

/** The right-click menu of a file, diff, review or pull request tab. */
export function PanelTabMenu({
  tabId,
  tab,
  paneId,
  tabIndex,
  tabCount,
  onOpenChange,
  children,
}: {
  tabId: string;
  tab: PanelTab;
  paneId: string;
  tabIndex: number;
  tabCount: number;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  const pinned = useUI((s) => !!s.tabStates[tabId]?.pinned);
  const projects = useUI((s) => s.projects);
  const blameOn = useLineBlameEnabled();
  const [historyOpen, setHistoryOpen] = useState(false);
  const file = tab.kind === "file" || tab.kind === "diff" ? tab : null;
  const gitTarget = tab.kind === "file" ? resolveFileGitTarget(tab, projects) : null;

  const reveal = () => {
    void FsReveal("", resolveFileTabAbsPath(file!))
      .then((res) => {
        if (res && !res.ok) toast.error(res.error || "Could not reveal file");
      })
      .catch(() => toast.error("Could not reveal file"));
  };
  const copyPath = () => {
    const abs = resolveFileTabAbsPath(file!);
    void navigator.clipboard?.writeText(abs).then(
      () => toast.success("Path copied", { description: abs }),
      () => toast.error("Could not copy path")
    );
  };

  return (
    <>
      <ContextMenu onOpenChange={onOpenChange}>
        <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
        <ContextMenuContent className="min-w-[13rem]" onCloseAutoFocus={(e) => e.preventDefault()}>
          {gitTarget ? (
            <>
              <ContextMenuItem onSelect={() => toggleLineBlame()}>
                <UserRound className="size-3.5 opacity-70" />
                {blameOn ? "Hide Blame" : "Show Blame"}
              </ContextMenuItem>
              <ContextMenuItem onSelect={() => setHistoryOpen(true)}>
                <History className="size-3.5 opacity-70" />
                File History
              </ContextMenuItem>
              <ContextMenuSeparator />
            </>
          ) : null}
          {file ? (
            <>
              <ContextMenuItem onSelect={reveal}>
                <ExternalLink className="size-3.5 opacity-70" />
                Reveal in Finder
              </ContextMenuItem>
              <ContextMenuItem onSelect={copyPath}>
                <Copy className="size-3.5 opacity-70" />
                Copy Path
              </ContextMenuItem>
              <ContextMenuSeparator />
            </>
          ) : null}
          <ContextMenuItem onSelect={() => togglePanelTabPin(tabId)}>
            {pinned ? <PinOff className="size-3.5 opacity-70" /> : <Pin className="size-3.5 opacity-70" />}
            {pinned ? "Unpin tab" : "Pin tab"}
          </ContextMenuItem>
          <ContextMenuItem onSelect={() => void undockTab(tabId)}>
            <AppWindow className="size-3.5 opacity-70" />
            Open in window
          </ContextMenuItem>
          {tabCount > 1 ? (
            <>
              <ContextMenuItem onSelect={() => void dropSessionOnPane(tabId, paneId, "right")}>
                <Columns2 className="size-3.5 opacity-70" />
                Split right
              </ContextMenuItem>
              <ContextMenuItem onSelect={() => void dropSessionOnPane(tabId, paneId, "bottom")}>
                <Rows2 className="size-3.5 opacity-70" />
                Split down
              </ContextMenuItem>
            </>
          ) : null}
          <ContextMenuSeparator />
          <TabCloseItems paneId={paneId} tabId={tabId} tabIndex={tabIndex} tabCount={tabCount} />
        </ContextMenuContent>
      </ContextMenu>
      {historyOpen && gitTarget ? (
        <FileHistoryDialog
          open
          onOpenChange={setHistoryOpen}
          projectId={gitTarget.projectId}
          repoPath={gitTarget.repoPath}
          path={gitTarget.relPath}
        />
      ) : null}
    </>
  );
}
