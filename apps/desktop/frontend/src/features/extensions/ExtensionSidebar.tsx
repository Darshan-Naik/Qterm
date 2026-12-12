import { useMemo, useState } from "react";
import { useGitStatus } from "@/queries";
import { isUnbound } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import { ExtensionFrame } from "./ExtensionFrame";
import { useAppExtensions, useBarRuntime } from "./store";
import type { ExtensionInfo, ExtensionSidebarView } from "./types";

type Tab = {
  key: string;
  extension: ExtensionInfo;
  view: ExtensionSidebarView;
  visible: boolean;
};

export function ExtensionSidebar() {
  const extensions = useAppExtensions();
  const runtime = useBarRuntime();
  const activeScope = useUI((s) => s.activeScope);
  const projects = useUI((s) => s.projects);
  const focusedSessionId = useUI((s) => s.focusedSessionId);
  const focusedSessionCwd = useUI((s) => {
    const hit = s.sessions.find((x) => x.id === s.focusedSessionId);
    return hit?.cwd || "";
  });

  const project = useMemo(() => {
    if (!activeScope || isUnbound(activeScope)) return undefined;
    return projects.find((p) => p.id === activeScope);
  }, [activeScope, projects]);

  const gitPath = focusedSessionCwd || project?.path || "";
  const { data: gitData } = useGitStatus(gitPath);
  const isGit = !!(gitData as { isRepo?: boolean } | undefined)?.isRepo;

  const tabs = useMemo(() => {
    const out: Tab[] = [];
    for (const ext of extensions) {
      if (!ext.enabled) continue;
      for (const view of ext.contributes?.sidebar || []) {
        if (view.side !== "right") continue;
        const placement = view.placement || "tab";
        if (placement !== "tab") continue;
        if (view.when === "git" && !isGit) continue;
        const key = `${ext.id}:${view.id}`;
        const rt = runtime[key];
        const visible = rt?.visible !== undefined ? rt.visible : !view.hidden;
        out.push({ key, extension: ext, view, visible });
      }
    }
    out.sort((a, b) => (a.view.order || 0) - (b.view.order || 0));
    return out.filter((t) => t.visible);
  }, [extensions, runtime, isGit]);

  const [active, setActive] = useState<string | null>(null);
  const activeKey = active && tabs.some((t) => t.key === active) ? active : tabs[0]?.key ?? null;
  const activeTab = tabs.find((t) => t.key === activeKey) || null;

  const context = useMemo(
    () =>
      project
        ? {
            projectId: project.id,
            projectPath: project.path,
            projectName: project.name,
            sessionId: focusedSessionId,
          }
        : undefined,
    [project, focusedSessionId]
  );

  if (!project || tabs.length === 0) return null;

  return (
    <aside className="flex h-full w-[280px] shrink-0 flex-col border-l border-border/50 bg-background">
      <div className="flex shrink-0 gap-1 overflow-x-auto border-b border-border/40 px-2 py-1.5">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            className={cn(
              "shrink-0 rounded-md px-2 py-1 text-[11.5px] font-medium transition-colors",
              activeKey === tab.key
                ? "bg-secondary text-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
            onClick={() => setActive(tab.key)}
          >
            {tab.view.title}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-hidden">
        {activeTab ? (
          <ExtensionFrame
            extensionId={activeTab.extension.id}
            entry={activeTab.view.entry}
            context={context}
            fill
            className="h-full"
          />
        ) : null}
      </div>
    </aside>
  );
}
