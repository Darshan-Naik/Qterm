import { Circle, FolderTree, GitBranch } from "lucide-react";
import { WithTooltip } from "@/components/ui/tooltip";
import { shortcutLabelFor } from "@/lib/shortcuts";
import { cn } from "@/lib/utils";
import { asStatus, chipTooltip, trackingLabel } from "./types";
import { openGitToolkitAt } from "./gitScope";
import { useGitStatus } from "@/queries";
import { uiStore, useUI } from "@/store/ui";

/** Compact git status control: opens the sidebar git panel. */
export function GitChip({
  projectId,
  path,
  projectName: _projectName,
  paneId = null,
  listenToShortcut = true,
  variant,
  always = true,
  worktree = false,
}: {
  projectId: string;
  path: string;
  projectName: string;
  paneId?: string | null;
  listenToShortcut?: boolean;
  variant: "sidebar" | "open" | "pane" | "session" | "meta";
  always?: boolean;
  worktree?: boolean;
  side?: "right" | "bottom";
}) {
  const { data } = useGitStatus(path);
  const git = asStatus(data);
  const gitPanel = useUI((s) => s.gitPanel);
  const active =
    gitPanel?.projectId === projectId && (gitPanel.paneId ?? null) === (paneId ?? null);
  const shortcut = shortcutLabelFor("gitToolkit", uiStore.get().keybindings);

  if (!git?.isRepo) return null;

  const track = trackingLabel(git.ahead, git.behind);
  const label = listenToShortcut ? `${chipTooltip(git)} (${shortcut})` : chipTooltip(git);

  return (
    <WithTooltip label={label} side={variant === "pane" ? "bottom" : "right"}>
      <button
        type="button"
        className={cn(
          "flex min-w-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-meta titlebar-no-drag",
          "text-muted-foreground transition-colors hover:bg-hover hover:text-foreground",
          active && "bg-accent text-accent-foreground",
          !always && "opacity-0 group-hover/pane:opacity-100 pointer-coarse:opacity-100"
        )}
        onClick={() =>
          void openGitToolkitAt(
            {
              projectId,
              paneId: paneId ?? `project:${projectId}`,
              view: "main",
            },
            uiStore.get().focusedSessionId
          )
        }
      >
        {worktree ? (
          <FolderTree className="size-3 shrink-0 opacity-70" />
        ) : (
          <GitBranch className="size-3 shrink-0 opacity-70" />
        )}
        <span className="truncate">{git.branch}</span>
        {track ? <span className="tabular-nums opacity-80">{track}</span> : null}
        {git.dirty && !track ? <Circle className="size-1.5 fill-status-waiting text-status-waiting" /> : null}
      </button>
    </WithTooltip>
  );
}
