import { FileDiff, GitPullRequest, Globe, Loader2 } from "lucide-react";
import { tabLabel } from "@/features/browser/address";
import { activeTabOf, useBrowserTabs } from "@/features/browser/tabsStore";
import { FileIcon } from "@/features/files/FileIcon";
import { panelTabDetail, panelTabTitle, type PanelTab } from "@/lib/panelTabs";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";

/** A file, diff, review, pull request or browser tab's label in a pane's tab strip. */
export function PanelTabTitle({ tabId, tab }: { tabId: string; tab: PanelTab }) {
  const preview = useUI((s) => !!s.tabStates[tabId]?.preview);
  const root = useUI((s) => s.projects.find((p) => p.id === tab.projectId)?.path);
  const browserTabs = useBrowserTabs(tab.kind === "browser" ? tab.projectId : undefined);
  const page =
    tab.kind === "browser"
      ? (tab.tabId ? browserTabs.find((t) => t.id === tab.tabId) : activeTabOf(browserTabs)) ?? null
      : null;

  if (tab.kind === "browser") {
    const label = page ? tabLabel(page) : "Browser";
    const detail = page?.agent
      ? `${label} · the agent is working here`
      : page && page.url !== "about:blank"
        ? page.url
        : label;
    return (
      <span className="flex min-w-0 flex-1 items-center gap-2 text-left text-xs leading-4" title={detail}>
        {page?.loading ? (
          <Loader2 className="size-3.5 shrink-0 animate-spin text-muted-foreground" />
        ) : page?.favicon ? (
          <img src={page.favicon} alt="" className="size-3.5 shrink-0 rounded-sm" draggable={false} />
        ) : (
          <Globe className="size-3.5 shrink-0 text-muted-foreground" />
        )}
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {page?.agent ? <span className="size-1.5 shrink-0 rounded-full bg-status-running" /> : null}
      </span>
    );
  }

  const Icon = tab.kind === "pull-request" ? GitPullRequest : FileDiff;
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2 text-left text-xs leading-4" title={panelTabDetail(tab)}>
      {tab.kind === "file" ? (
        <FileIcon path={tab.path} />
      ) : (
        <Icon className="size-3.5 shrink-0 text-muted-foreground" />
      )}
      <span className={cn("min-w-0 flex-1 truncate", preview && "pr-0.5 italic text-muted-foreground")}>{panelTabTitle(tab, root)}</span>
    </span>
  );
}
