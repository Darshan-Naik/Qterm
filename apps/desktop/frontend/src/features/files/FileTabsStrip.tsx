import { useMemo, useState } from "react";
import {
  ChevronsRight,
  Copy,
  ExternalLink,
  History,
  Layers,
  Pin,
  PinOff,
  UserRound,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { WithTooltip } from "@/components/ui/tooltip";
import { dismissExclusiveMenus } from "@/hooks/useExclusiveMenu";
import { projectAccent } from "@/lib/projectColors";
import { isUnbound } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import type { OpenFileTab } from "@/store/types";
import { FsReveal } from "../../../wailsjs/go/main/App";
import { toggleLineBlame, useLineBlameEnabled } from "./fileBlamePref";
import { FileHistoryDialog } from "./FileHistoryButton";
import {
  activateFileTab,
  closeFileTab,
  closeFileTabsToRight,
  fileTabId,
  orderedFileTabs,
  promoteFileTab,
  resolveFileGitTarget,
  resolveFileTabAbsPath,
  toggleFileTabPin,
} from "./open";

type HistoryTarget = {
  projectId: string;
  repoPath: string;
  path: string;
};

/**
 * Renders open file tabs inside the 35px pane tab bar (both when a session
 * pane is visible and when a file viewer overlay is active) with a right-click
 * menu for Blame, File History, Reveal/Copy Path, and tab close actions.
 */
export function FileTabsStrip({ hasPrecedingTabs }: { hasPrecedingTabs: boolean }) {
  const openFileTabs = useUI((s) => s.openFileTabs);
  const editorOverlay = useUI((s) => s.editorOverlay);
  const projects = useUI((s) => s.projects);
  const blameOn = useLineBlameEnabled();
  const [historyTarget, setHistoryTarget] = useState<HistoryTarget | null>(null);

  const activeFileId =
    editorOverlay?.kind === "file" ? fileTabId(editorOverlay) : null;

  // Ensure an active file overlay restored from navigation history still has a tab,
  // and sort pinned file tabs first.
  const tabs = useMemo<OpenFileTab[]>(() => {
    const list =
      editorOverlay?.kind === "file" &&
      activeFileId &&
      !openFileTabs.some((t) => t.id === activeFileId)
        ? [
            ...openFileTabs,
            {
              id: activeFileId,
              projectId: editorOverlay.projectId,
              repoPath: editorOverlay.repoPath,
              path: editorOverlay.path,
              preview: false,
              revealLine: editorOverlay.revealLine,
              revealToken: editorOverlay.revealToken,
            },
          ]
        : openFileTabs;
    return orderedFileTabs(list);
  }, [openFileTabs, editorOverlay, activeFileId]);

  if (tabs.length === 0) return null;

  const closeOthers = async (keepId: string) => {
    const others = tabs
      .filter((t) => t.id !== keepId && !t.pinned)
      .map((t) => t.id);
    for (const id of others) {
      const ok = await closeFileTab(id);
      if (!ok) break;
    }
  };

  const closeAll = async () => {
    const unpinned = tabs.filter((t) => !t.pinned).map((t) => t.id);
    for (const id of unpinned) {
      const ok = await closeFileTab(id);
      if (!ok) break;
    }
  };

  return (
    <>
      {tabs.map((tab, index) => {
        const isActive = activeFileId === tab.id;
        const name = tab.path.split("/").pop() || tab.path;
        const gitTarget = resolveFileGitTarget(tab, projects);
        const resolvedProjectId = gitTarget?.projectId || tab.projectId;
        const proj =
          resolvedProjectId && !isUnbound(resolvedProjectId)
            ? projects.find((p) => p.id === resolvedProjectId)
            : undefined;
        const accentColor = proj?.color ? projectAccent(proj.color) : null;
        const topAccent = isActive
          ? accentColor || "var(--primary)"
          : accentColor
            ? `color-mix(in oklab, ${accentColor} 20%, transparent)`
            : "transparent";

        const handleReveal = () => {
          const abs = resolveFileTabAbsPath(tab);
          void FsReveal(tab.projectId && !tab.repoPath ? tab.projectId : "", tab.projectId && !tab.repoPath ? tab.path : abs)
            .then((res) => {
              if (res && !res.ok) toast.error(res.error || "Could not reveal file");
            })
            .catch(() => toast.error("Could not reveal file"));
        };

        const handleCopyPath = () => {
          const abs = resolveFileTabAbsPath(tab);
          void navigator.clipboard?.writeText(abs).then(
            () => toast.success("Path copied", { description: abs }),
            () => toast.error("Could not copy path"),
          );
        };

        return (
          <ContextMenu
            key={tab.id}
            onOpenChange={(open) => {
              if (open) dismissExclusiveMenus();
            }}
          >
            <ContextMenuTrigger asChild>
              <div
                data-file-tab={tab.id}
                title={tab.path}
                className={cn(
                  "group/tab relative flex h-full min-w-0 max-w-[216px] shrink-0 cursor-pointer items-center gap-2.5 overflow-hidden px-3.5 text-xs tracking-[-0.005em] shadow-[inset_-1px_0_0_var(--border)] transition-[background-color,color,opacity] duration-150 ease-out [font-feature-settings:'tnum','cv11']",
                  (hasPrecedingTabs || index > 0) &&
                    "-ml-px before:pointer-events-none before:absolute before:inset-y-0 before:left-0 before:w-px before:bg-border",
                  isActive
                    ? "bg-panel text-foreground"
                    : "bg-transparent text-muted-foreground opacity-[0.62] hover:bg-accent/35 hover:text-foreground hover:opacity-95",
                )}
                onMouseDown={(e) => {
                  if (e.button === 1) {
                    e.preventDefault();
                    e.stopPropagation();
                    void closeFileTab(tab.id);
                    return;
                  }
                  if (e.button === 0 && !(e.target as HTMLElement).closest("button")) {
                    activateFileTab(tab.id);
                  }
                }}
                onDoubleClick={() => promoteFileTab(tab.id)}
              >
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-x-0 top-0 h-[2px] transition-colors duration-150"
                  style={{ backgroundColor: topAccent }}
                />
                <span className={cn("min-w-0 truncate", tab.preview && !tab.dirty && "italic")}>
                  {name}
                </span>
                {tab.dirty ? (
                  <span
                    className="inline-block size-1.5 shrink-0 rounded-full bg-amber-400"
                    title="Unsaved changes"
                  />
                ) : null}
                {tab.pinned ? (
                  <WithTooltip label="Unpin file" side="bottom">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleFileTabPin(tab.id);
                      }}
                      onMouseDown={(e) => e.stopPropagation()}
                      aria-label={`Unpin ${name}`}
                      className="shrink-0 rounded p-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    >
                      <Pin className="size-3" />
                    </button>
                  </WithTooltip>
                ) : (
                  <WithTooltip label="Close file" side="bottom">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void closeFileTab(tab.id);
                      }}
                      onMouseDown={(e) => e.stopPropagation()}
                      aria-label={`Close ${name}`}
                      className="shrink-0 rounded p-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    >
                      <X className="size-3" />
                    </button>
                  </WithTooltip>
                )}
              </div>
            </ContextMenuTrigger>
            <ContextMenuContent
              className="w-48"
              onCloseAutoFocus={(e) => e.preventDefault()}
            >
              {gitTarget ? (
                <>
                  <ContextMenuItem onSelect={() => toggleLineBlame()}>
                    <UserRound className="size-3.5 opacity-70" />
                    {blameOn ? "Hide Blame" : "Show Blame"}
                  </ContextMenuItem>
                  <ContextMenuItem
                    onSelect={() =>
                      setHistoryTarget({
                        projectId: gitTarget.projectId,
                        repoPath: gitTarget.repoPath,
                        path: gitTarget.relPath,
                      })
                    }
                  >
                    <History className="size-3.5 opacity-70" />
                    File History
                  </ContextMenuItem>
                  <ContextMenuSeparator />
                </>
              ) : null}
              <ContextMenuItem onSelect={handleReveal}>
                <ExternalLink className="size-3.5 opacity-70" />
                Reveal in Finder
              </ContextMenuItem>
              <ContextMenuItem onSelect={handleCopyPath}>
                <Copy className="size-3.5 opacity-70" />
                Copy Path
              </ContextMenuItem>
              <ContextMenuSeparator />
              <ContextMenuItem onSelect={() => toggleFileTabPin(tab.id)}>
                {tab.pinned ? (
                  <PinOff className="size-3.5 opacity-70" />
                ) : (
                  <Pin className="size-3.5 opacity-70" />
                )}
                {tab.pinned ? "Unpin file" : "Pin file"}
              </ContextMenuItem>
              <ContextMenuSeparator />
              <ContextMenuItem onSelect={() => void closeFileTab(tab.id)}>
                <X className="size-3.5 opacity-70" />
                Close
              </ContextMenuItem>
              {tabs.length > 1 ? (
                <ContextMenuItem onSelect={() => void closeOthers(tab.id)}>
                  <XCircle className="size-3.5 opacity-70" />
                  Close Others
                </ContextMenuItem>
              ) : null}
              {tabs.length > 1 && index < tabs.length - 1 ? (
                <ContextMenuItem onSelect={() => void closeFileTabsToRight(tab.id)}>
                  <ChevronsRight className="size-3.5 opacity-70" />
                  Close to the Right
                </ContextMenuItem>
              ) : null}
              {tabs.length > 1 ? (
                <ContextMenuItem
                  className="text-destructive focus:text-destructive"
                  onSelect={() => void closeAll()}
                >
                  <Layers className="size-3.5 opacity-70" />
                  Close All Files
                </ContextMenuItem>
              ) : null}
            </ContextMenuContent>
          </ContextMenu>
        );
      })}
      {historyTarget ? (
        <FileHistoryDialog
          open={true}
          onOpenChange={(next) => {
            if (!next) setHistoryTarget(null);
          }}
          projectId={historyTarget.projectId}
          repoPath={historyTarget.repoPath}
          path={historyTarget.path}
        />
      ) : null}
    </>
  );
}
