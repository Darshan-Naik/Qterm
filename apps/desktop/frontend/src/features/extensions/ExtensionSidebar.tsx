import { useEffect, useState } from "react";
import { WithTooltip } from "@/components/ui/tooltip";
import { useGitStatus } from "@/queries";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import { ExtensionFrame } from "./ExtensionFrame";
import { ExtensionIcon } from "./ExtensionIcon";
import { useBarContext } from "./barItems";
import { useExtensionSidebarViews } from "./sidebarViews";

const DEFAULT_BLOCK_HEIGHT = 160;

/**
 * Pinned top or bottom extension blocks for a sidebar side. Absent while none is showing.
 */
export function ExtensionSidebarBlocks({
  side,
  placement,
}: {
  side: "left" | "right";
  placement: "top" | "bottom";
}) {
  const context = useBarContext();
  const gitPath = String(context.cwd || context.projectPath || "");
  const { data: gitData } = useGitStatus(gitPath || undefined);
  const isGit = !!(gitData as { isRepo?: boolean } | undefined)?.isRepo;
  const blocks = useExtensionSidebarViews(side, isGit).filter((v) => v.placement === placement);

  if (blocks.length === 0) return null;

  return (
    <div
      data-region={`extension-sidebar-${side}-${placement}`}
      className={cn(
        "shrink-0",
        placement === "top" ? "border-b border-border/60" : "border-t border-border/60"
      )}
    >
      {blocks.map((shown) => (
        <div
          key={shown.key}
          data-extension-view={shown.key}
          className="shrink-0 border-b border-border/50 last:border-b-0"
          style={{ height: shown.view.height ?? DEFAULT_BLOCK_HEIGHT }}
        >
          <ExtensionFrame
            extensionId={shown.extension.id}
            entry={shown.view.entry}
            context={context}
            fill
            className="h-full"
          />
        </div>
      ))}
    </div>
  );
}

/**
 * Left-side extension views beside the sidebar: blocks pinned to the top
 * and bottom, and tabs between them. Absent while none is showing.
 */
export function ExtensionSidebar() {
  const sidebarOpen = useUI((s) => s.sidebarOpen);
  const context = useBarContext();
  const gitPath = String(context.cwd || context.projectPath || "");
  const { data: gitData } = useGitStatus(gitPath || undefined);
  const isGit = !!(gitData as { isRepo?: boolean } | undefined)?.isRepo;
  const views = useExtensionSidebarViews("left", isGit);
  const [active, setActive] = useState<string | null>(null);

  useEffect(() => {
    const onShow = (e: Event) => {
      const key = (e as CustomEvent<string>).detail;
      if (typeof key === "string") setActive(key);
    };
    window.addEventListener("qterm:show-extension-left", onShow);
    return () => window.removeEventListener("qterm:show-extension-left", onShow);
  }, []);

  if (!sidebarOpen || views.length === 0) return null;

  const top = views.filter((v) => v.placement === "top");
  const bottom = views.filter((v) => v.placement === "bottom");
  const tabs = views.filter((v) => v.placement === "tab");
  const activeTab = tabs.find((t) => t.key === active) ?? tabs[0];

  const block = (shown: (typeof views)[number]) => (
    <div
      key={shown.key}
      data-extension-view={shown.key}
      className="shrink-0 border-b border-border/50 last:border-b-0"
      style={{ height: shown.view.height ?? DEFAULT_BLOCK_HEIGHT }}
    >
      <ExtensionFrame
        extensionId={shown.extension.id}
        entry={shown.view.entry}
        context={context}
        fill
        className="h-full"
      />
    </div>
  );

  return (
    <aside
      data-region="extension-sidebar-left"
      className="flex h-full w-[260px] shrink-0 flex-col overflow-hidden border-r border-border/60 bg-sidebar text-sidebar-foreground"
    >
      {top.map(block)}
      {activeTab ? (
        <div className="flex min-h-0 flex-1 flex-col">
          {tabs.length > 1 ? (
            <nav className="flex h-8 shrink-0 items-stretch gap-0.5 border-b border-border/60 px-1" aria-label="Extension views">
              {tabs.map((tab) => {
                const on = tab.key === activeTab.key;
                return (
                  <WithTooltip key={tab.key} label={tab.view.title}>
                    <button
                      type="button"
                      aria-pressed={on}
                      aria-label={tab.view.title}
                      className={cn(
                        "relative flex h-full min-w-0 items-center justify-center gap-1.5 px-2 text-[12px] font-medium transition-colors",
                        on ? "text-foreground" : "text-muted-foreground hover:text-foreground"
                      )}
                      onClick={() => setActive(tab.key)}
                    >
                      <ExtensionIcon extensionId={tab.extension.id} icon={tab.view.icon} className="size-3.5" />
                      <span className="min-w-0 truncate">{tab.view.title}</span>
                      {on ? (
                        <span className="absolute inset-x-1.5 bottom-0 h-[2px] rounded-full bg-primary" aria-hidden />
                      ) : null}
                    </button>
                  </WithTooltip>
                );
              })}
            </nav>
          ) : null}
          <div className="min-h-0 flex-1">
            <ExtensionFrame
              key={activeTab.key}
              extensionId={activeTab.extension.id}
              entry={activeTab.view.entry}
              context={context}
              fill
              className="h-full"
            />
          </div>
        </div>
      ) : (
        <div className="flex-1" />
      )}
      {bottom.map(block)}
    </aside>
  );
}
