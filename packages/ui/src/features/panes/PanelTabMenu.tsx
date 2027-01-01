import { useState, type ReactNode } from "react";
import { AnimatePresence } from "motion/react";
import { Copy, ExternalLink, History, RotateCcw, Save, UserRound } from "lucide-react";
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
import { resolveFileGitTarget, resolveFileTabAbsPath } from "@/features/files/open";
import { useIsUnsaved } from "@/hooks/useUnsaved";
import type { PanelTab } from "@/lib/panelTabs";
import { applyUnsaved } from "@/lib/unsavedWork";
import { useUI } from "@/store/ui";
import { FsReveal } from "../../../wailsjs/go/main/App";
import { TabCloseItems, type TabStrip } from "./TabCloseItems";
import { TabPlaceItems } from "./TabPlaceItems";

/** The right-click menu of a file, diff, review or pull request tab. */
export function PanelTabMenu({
  tabId,
  tab,
  paneId,
  strip,
  onOpenChange,
  children,
}: {
  tabId: string;
  tab: PanelTab;
  paneId: string;
  strip: TabStrip;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  const projects = useUI((s) => s.projects);
  const blameOn = useLineBlameEnabled();
  const [historyOpen, setHistoryOpen] = useState(false);
  const file = tab.kind === "file" || tab.kind === "diff" ? tab : null;
  const absPath = tab.kind === "file" ? resolveFileTabAbsPath(tab) : "";
  const dirty = useIsUnsaved(absPath);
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
                <UserRound className="size-3.5" />
                {blameOn ? "Hide blame" : "Show blame"}
              </ContextMenuItem>
              <ContextMenuItem onSelect={() => setHistoryOpen(true)}>
                <History className="size-3.5" />
                File history
              </ContextMenuItem>
              <ContextMenuSeparator />
            </>
          ) : null}
          {file ? (
            <>
              <ContextMenuItem onSelect={reveal}>
                <ExternalLink className="size-3.5" />
                Reveal in Finder
              </ContextMenuItem>
              <ContextMenuItem onSelect={copyPath}>
                <Copy className="size-3.5" />
                Copy path
              </ContextMenuItem>
              <ContextMenuSeparator />
            </>
          ) : null}
          <TabPlaceItems paneId={paneId} tabId={tabId} strip={strip} />
          <ContextMenuSeparator />
          {dirty ? (
            <>
              <ContextMenuItem onSelect={() => void applyUnsaved([absPath], "save")} shortcut="⌘S">
                <Save className="size-3.5" />
                Save
              </ContextMenuItem>
              <ContextMenuItem onSelect={() => void applyUnsaved([absPath], "discard")}>
                <RotateCcw className="size-3.5" />
                Revert file
              </ContextMenuItem>
              <ContextMenuSeparator />
            </>
          ) : null}
          <TabCloseItems paneId={paneId} tabId={tabId} strip={strip} />
        </ContextMenuContent>
      </ContextMenu>
      <AnimatePresence>
        {historyOpen && gitTarget ? (
          <FileHistoryDialog
            open
            onOpenChange={setHistoryOpen}
            projectId={gitTarget.projectId}
            repoPath={gitTarget.repoPath}
            path={gitTarget.relPath}
          />
        ) : null}
      </AnimatePresence>
    </>
  );
}
