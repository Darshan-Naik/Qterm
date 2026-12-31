import { FileDiff, GitPullRequest } from "lucide-react";
import { FileIcon } from "@/features/files/FileIcon";
import { panelTabDetail, panelTabTitle, type PanelTab } from "@/lib/panelTabs";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";

/** A file, diff, review or pull request tab's label in a pane's tab strip. */
export function PanelTabTitle({ tabId, tab }: { tabId: string; tab: PanelTab }) {
  const preview = useUI((s) => !!s.tabStates[tabId]?.preview);
  const dirty = useUI((s) => !!s.tabStates[tabId]?.dirty);
  const root = useUI((s) => s.projects.find((p) => p.id === tab.projectId)?.path);
  const Icon = tab.kind === "pull-request" ? GitPullRequest : FileDiff;
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2 text-left text-xs leading-4" title={panelTabDetail(tab)}>
      {tab.kind === "file" ? (
        <FileIcon path={tab.path} />
      ) : (
        <Icon className="size-3.5 shrink-0 text-muted-foreground" />
      )}
      <span className={cn("min-w-0 flex-1 truncate", preview && "italic")}>{panelTabTitle(tab, root)}</span>
      {dirty ? (
        <span className="inline-block size-1.5 shrink-0 rounded-full bg-status-waiting" title="Unsaved changes" />
      ) : null}
    </span>
  );
}
