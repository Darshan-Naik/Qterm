import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { confirm } from "@/lib/confirm";
import { errorMessage } from "@/lib/errorMessage";
import { cn } from "@/lib/utils";
import { currentScope, isUnbound } from "@/lib/sessions";
import { useUI } from "@/store/ui";
import {
  InstallMcpExtension,
  McpDirectoryDialog,
  McpServerDialog,
  type DirectoryEntry,
  type McpServerDraft,
} from "@/features/mcp";
import {
  GetAgentToolsCaps,
  InstallAgentTool,
  ListAgentTools,
  SetAgentToolEnabled,
  UninstallAgentTool,
  UpdateAgentTool,
} from "../../../../wailsjs/go/main/App";
import { AgentToolRow, type AgentToolItem } from "./AgentToolRow";
import { AgentToolsMarketplaceTab } from "./AgentToolsMarketplaceTab";
import {
  deriveAgentToolsView,
  normalizeServerConfig,
  type AgentToolsTab,
  type ToolsCaps,
} from "./agentToolsModel";

export function AgentToolsPanel({
  cliID,
  cliName,
  open,
  onOpenChange,
}: {
  cliID: string;
  cliName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [caps, setCaps] = useState<ToolsCaps | null>(null);
  const [tools, setTools] = useState<AgentToolItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<AgentToolsTab>("plugins");
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [showAddMarketplace, setShowAddMarketplace] = useState(false);
  const [marketplaceSource, setMarketplaceSource] = useState("");
  const [showQuickInstall, setShowQuickInstall] = useState(false);
  const [quickSource, setQuickSource] = useState("");
  const [directoryOpen, setDirectoryOpen] = useState(false);
  const [serverDraft, setServerDraft] = useState<McpServerDraft | null>(null);
  const [serverOpen, setServerOpen] = useState(false);
  const projects = useUI((s) => s.projects);

  const projectPath = useMemo(() => {
    const scope = currentScope();
    if (isUnbound(scope)) return "";
    return projects.find((p) => p.id === scope)?.path || "";
  }, [projects]);

  const openServerEditor = (draft: McpServerDraft) => {
    setServerDraft(draft);
    setServerOpen(true);
  };

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [nextCaps, nextTools] = await Promise.all([
        GetAgentToolsCaps(cliID) as Promise<ToolsCaps>,
        ListAgentTools(cliID) as Promise<AgentToolItem[]>,
      ]);
      setCaps(nextCaps || null);
      setTools(Array.isArray(nextTools) ? nextTools : []);
    } catch (e: unknown) {
      toast.error(errorMessage(e, "Failed to load tools"));
    } finally {
      setLoading(false);
    }
  }, [cliID]);

  useEffect(() => {
    if (!open) return;
    setTab("plugins");
    setQuery("");
    setExpanded({});
    setShowAddMarketplace(false);
    setShowQuickInstall(false);
    void refresh();
  }, [open, refresh]);

  const view = useMemo(() => deriveAgentToolsView(tools, caps, query), [tools, caps, query]);

  const runBusy = async (fallbackErr: string, fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e: unknown) {
      toast.error(errorMessage(e, fallbackErr));
    } finally {
      setBusy(false);
    }
  };

  const installMcpb = () =>
    runBusy("Install failed", async () => {
      const res = await InstallMcpExtension();
      if (!res?.ok) {
        if (res?.error) toast.error(res.error);
        return;
      }
      if (!res.draft) {
        toast.error("Install returned no draft");
        return;
      }
      openServerEditor({
        name: res.draft.name || "",
        title: res.draft.title,
        description: res.draft.description,
        scope: projectPath ? "project" : "user",
        config: normalizeServerConfig(res.draft.config),
        required: res.draft.required,
      });
    });

  const addDirectoryEntry = (entry: DirectoryEntry) => {
    setDirectoryOpen(false);
    openServerEditor({
      name: entry.name || "",
      title: entry.title,
      description: entry.description,
      scope: projectPath ? "project" : "user",
      config: normalizeServerConfig(entry.config),
      required: entry.required,
    });
  };

  const toggleExpand = (id: string) => setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));

  const installPlugin = (source: string) => {
    const src = source.trim();
    if (!src) {
      toast.error("Enter a plugin id");
      return Promise.resolve();
    }
    return runBusy("Install failed", async () => {
      await InstallAgentTool(cliID, "plugin", src);
      setQuickSource("");
      setShowQuickInstall(false);
      toast.success("Installed");
      await refresh();
    });
  };

  const addMarketplace = () => {
    const src = marketplaceSource.trim();
    if (!src) {
      toast.error("Enter a marketplace source");
      return Promise.resolve();
    }
    return runBusy("Add failed", async () => {
      await InstallAgentTool(cliID, "marketplace", src);
      setMarketplaceSource("");
      setShowAddMarketplace(false);
      toast.success("Marketplace added");
      await refresh();
    });
  };

  const uninstall = async (tool: AgentToolItem) => {
    if (tool.managedBy) return;
    const ok = await confirm({
      title: `Remove “${tool.name}”?`,
      description: `This will uninstall the ${tool.kind} from ${cliName}.`,
      confirmLabel: "Uninstall",
      destructive: true,
    });
    if (!ok) return;
    await runBusy("Uninstall failed", async () => {
      await UninstallAgentTool(cliID, tool.kind, tool.id);
      toast.success("Uninstalled");
      await refresh();
    });
  };

  const update = (tool: AgentToolItem) => {
    if (tool.managedBy) return Promise.resolve();
    return runBusy("Update failed", async () => {
      await UpdateAgentTool(cliID, tool.kind, tool.id);
      toast.success("Updated");
      await refresh();
    });
  };

  const toggle = async (tool: AgentToolItem, enabled: boolean) => {
    if (tool.managedBy) return;
    setBusy(true);
    try {
      await SetAgentToolEnabled(cliID, tool.kind, tool.id, enabled);
      setTools((prev) =>
        prev.map((t) => (t.id === tool.id && t.kind === tool.kind ? { ...t, enabled } : t)),
      );
    } catch (e: unknown) {
      toast.error(errorMessage(e, "Update failed"));
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const emptyState = (title: string, body: string, action?: { label: string; onClick: () => void }) => (
    <div className="flex flex-col items-start gap-3 px-5 py-10">
      <div>
        <div className="text-[13px] font-medium">{title}</div>
        <p className="mt-1 max-w-sm text-[12.5px] leading-relaxed text-muted-foreground">{body}</p>
      </div>
      {action ? (
        <Button size="md" variant="secondary" onClick={action.onClick}>
          {action.label}
        </Button>
      ) : null}
    </div>
  );

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="p-0" showClose size="xl" aria-describedby={undefined}>
          <div className="flex max-h-[min(40rem,calc(100vh-3rem))] flex-col overflow-hidden">
            <div className="shrink-0 space-y-4 border-b border-border/50 px-5 pb-4 pt-5">
              <DialogHeader>
                <DialogTitle>{cliName}</DialogTitle>
              </DialogHeader>

              {loading && !caps ? (
                <div className="text-[12px] text-muted-foreground">Loading…</div>
              ) : !caps?.list ? (
                <div className="text-[12px] text-muted-foreground">Tools aren’t available for this CLI.</div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <TabChip active={tab === "plugins"} onClick={() => setTab("plugins")}>
                      Plugins
                      <Count>{view.plugins.length}</Count>
                    </TabChip>
                    {view.hasSkills ? (
                      <TabChip active={tab === "skills"} onClick={() => setTab("skills")}>
                        Skills
                        <Count>{view.skillRows.length}</Count>
                      </TabChip>
                    ) : null}
                    {view.hasMCP ? (
                      <TabChip active={tab === "mcp"} onClick={() => setTab("mcp")}>
                        MCP
                        <Count>{view.mcpRows.length}</Count>
                      </TabChip>
                    ) : null}
                    {view.hasMarketplace ? (
                      <TabChip active={tab === "marketplace"} onClick={() => setTab("marketplace")}>
                        Marketplace
                        <Count>{view.catalogCount}</Count>
                      </TabChip>
                    ) : null}
                    <button
                      type="button"
                      className="ml-auto cursor-pointer text-[11.5px] text-muted-foreground hover:text-foreground"
                      disabled={loading || busy}
                      onClick={() => void refresh()}
                    >
                      Refresh
                    </button>
                  </div>

                  <Input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={
                      tab === "marketplace"
                        ? "Search catalog…"
                        : tab === "plugins"
                          ? "Search plugins…"
                          : "Search…"
                    }
                    disabled={busy}
                  />
                </>
              )}
            </div>

            {caps?.list ? (
              <div className="min-h-0 flex-1 overflow-y-auto">
                {tab === "plugins" ? (
                  view.plugins.length === 0 ? (
                    loading ? (
                      <div className="px-5 py-10 text-[12px] text-muted-foreground">Loading…</div>
                    ) : (
                      emptyState(
                        "No plugins yet",
                        "Install from Marketplace to get started.",
                        view.hasMarketplace
                          ? { label: "Open marketplace", onClick: () => setTab("marketplace") }
                          : undefined,
                      )
                    )
                  ) : (
                    <div className="divide-y divide-border/40">
                      {view.plugins.map((tool) => (
                        <AgentToolRow
                          key={`${tool.kind}:${tool.id}`}
                          tool={tool}
                          canEnable={!!caps.enable}
                          canUninstall={!!caps.uninstall}
                          canUpdate={!!caps.update}
                          busy={busy}
                          expanded={!!expanded[tool.id]}
                          onToggleExpand={() => toggleExpand(tool.id)}
                          onToggle={(enabled) => void toggle(tool, enabled)}
                          onUpdate={() => void update(tool)}
                          onUninstall={() => void uninstall(tool)}
                        />
                      ))}
                    </div>
                  )
                ) : null}

                {tab === "skills" ? (
                  view.skillRows.length === 0 ? (
                    emptyState("No skills", "Plugin skills and standalone skills appear here.")
                  ) : (
                    <div className="divide-y divide-border/40">
                      {view.skillRows.map((tool) => (
                        <AgentToolRow
                          key={`${tool.kind}:${tool.id}`}
                          tool={tool}
                          canUninstall={!tool.managedBy && !!caps.uninstall}
                          canUpdate={!tool.managedBy && !!caps.update}
                          busy={busy}
                          onUpdate={() => void update(tool)}
                          onUninstall={() => void uninstall(tool)}
                        />
                      ))}
                    </div>
                  )
                ) : null}

                {tab === "mcp" ? (
                  <div>
                    <div className="flex flex-wrap items-center gap-2 border-b border-border/40 px-5 py-3">
                      <Button
                        size="md"
                        variant="secondary"
                        disabled={busy}
                        onClick={() => setDirectoryOpen(true)}
                      >
                        Browse directory
                      </Button>
                      <Button
                        size="md"
                        variant="ghost"
                        className="text-muted-foreground"
                        disabled={busy}
                        onClick={() => void installMcpb()}
                      >
                        Install .mcpb
                      </Button>
                    </div>
                    {view.mcpRows.length === 0 ? (
                      emptyState(
                        "No MCP servers",
                        "Browse the directory or install a .mcpb package, then save a server for this CLI.",
                      )
                    ) : (
                      <div className="divide-y divide-border/40">
                        {view.mcpRows.map((tool) => (
                          <AgentToolRow
                            key={`${tool.kind}:${tool.id}`}
                            tool={tool}
                            canUninstall={!tool.managedBy && !tool.system && !!caps.uninstall}
                            busy={busy}
                            onUninstall={() => void uninstall(tool)}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                ) : null}

                {tab === "marketplace" ? (
                  <AgentToolsMarketplaceTab
                    caps={caps}
                    loading={loading}
                    busy={busy}
                    sections={view.marketplaceSections}
                    installedIDs={view.installedIDs}
                    expanded={expanded}
                    showAddMarketplace={showAddMarketplace}
                    marketplaceSource={marketplaceSource}
                    showQuickInstall={showQuickInstall}
                    quickSource={quickSource}
                    onToggleAddMarketplace={() => setShowAddMarketplace((v) => !v)}
                    onMarketplaceSourceChange={setMarketplaceSource}
                    onAddMarketplace={() => void addMarketplace()}
                    onToggleQuickInstall={() => setShowQuickInstall((v) => !v)}
                    onQuickSourceChange={setQuickSource}
                    onInstallPlugin={(source) => void installPlugin(source)}
                    onToggleExpand={toggleExpand}
                    onUpdate={(tool) => void update(tool)}
                    onUninstall={(tool) => void uninstall(tool)}
                  />
                ) : null}
              </div>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>

      <McpDirectoryDialog
        open={directoryOpen}
        onOpenChange={setDirectoryOpen}
        onAdd={addDirectoryEntry}
      />
      <McpServerDialog
        open={serverOpen}
        onOpenChange={(next) => {
          setServerOpen(next);
          if (!next) setServerDraft(null);
        }}
        cliID={cliID}
        projectPath={projectPath}
        draft={serverDraft}
        onSaved={() => void refresh()}
      />
    </>
  );
}

function TabChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-medium transition-colors",
        active ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

function Count({ children }: { children: React.ReactNode }) {
  return <span className="text-[11px] opacity-60">{children}</span>;
}
