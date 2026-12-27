import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ProviderPicker } from "@/components/agent/ProviderPicker";
import { useInstalledAdapters } from "@/hooks/useInstalledAdapters";
import { confirm } from "@/lib/confirm";
import { errorMessage } from "@/lib/errorMessage";
import { providerLabel } from "@/lib/providers";
import { cn } from "@/lib/utils";
import { currentScope, isUnbound } from "@/lib/sessions";
import { workingSessionId } from "@/lib/workingSession";
import { useUI } from "@/store/ui";
import {
  InstallMcpExtension,
  McpDirectoryDialog,
  McpServerDialog,
  RemoveMcpServer,
  type DirectoryEntry,
  type McpScope,
  type McpServerDraft,
} from "@/features/mcp";
import { ChatMcpReconnect, ChatMcpServers, McpStatus } from "@/features/mcp/api";
import {
  PluginUpdateStatus,
  latestFor,
  recheckPluginUpdates,
  updatablePlugins,
  usePluginUpdates,
} from "@/features/plugin-updates";
import type { ChatMcpServer, McpStatusResult } from "@/features/mcp/types";
import {
  GetAgentToolsCaps,
  InstallAgentTool,
  ListAgentToolsIn,
  SetAgentToolEnabled,
  UninstallAgentTool,
  UpdateAgentTool,
} from "../../../../wailsjs/go/main/App";
import { AgentToolRow, type AgentToolItem } from "./AgentToolRow";
import { AgentToolsLiveServers, type LiveServer } from "./AgentToolsLiveServers";
import { AgentToolsMcpTab } from "./AgentToolsMcpTab";
import { AgentToolsMarketplaceTab } from "./AgentToolsMarketplaceTab";
import {
  deriveAgentToolsView,
  firstTab,
  normalizeServerConfig,
  type AgentToolsTab,
  type ToolsCaps,
} from "./agentToolsModel";

const NO_SCOPES: McpScope[] = [];

export function AgentToolsPanel({
  cliID,
  open,
  onPick,
  onOpenChange,
}: {
  cliID: string;
  open: boolean;
  /** Shows another agent's tools instead. */
  onPick: (cliID: string) => void;
  onOpenChange: (open: boolean) => void;
}) {
  const { adapters: providers, defaultAdapterId } = useInstalledAdapters(open);
  const cliName = providers.find((p) => p.id === cliID)?.name ?? providerLabel(cliID);
  const [caps, setCaps] = useState<ToolsCaps | null>(null);
  const [tools, setTools] = useState<AgentToolItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  // Until the user picks a tab, the first one with something to show.
  const [pickedTab, setTab] = useState<AgentToolsTab | null>(null);
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [showAddMarketplace, setShowAddMarketplace] = useState(false);
  const [marketplaceSource, setMarketplaceSource] = useState("");
  const [showQuickInstall, setShowQuickInstall] = useState(false);
  const [quickSource, setQuickSource] = useState("");
  const [directoryOpen, setDirectoryOpen] = useState(false);
  const [serverDraft, setServerDraft] = useState<McpServerDraft | null>(null);
  const [serverOpen, setServerOpen] = useState(false);
  const [liveStatus, setLiveStatus] = useState<McpStatusResult | null>(null);
  const [sessionMcpServers, setSessionMcpServers] = useState<ChatMcpServer[] | null>(null);
  const [liveLoading, setLiveLoading] = useState(false);
  const [reconnecting, setReconnecting] = useState<string | null>(null);
  const pluginUpdates = usePluginUpdates(cliID, open);
  const [recheckingPlugins, setRecheckingPlugins] = useState(false);
  const [updatingAllPlugins, setUpdatingAllPlugins] = useState(false);
  const [updatingMarketplaces, setUpdatingMarketplaces] = useState(false);
  const projects = useUI((s) => s.projects);
  const sessions = useUI((s) => s.sessions);
  const focusedSessionId = useUI(workingSessionId);

  const projectId = useMemo(() => {
    const scope = currentScope();
    return isUnbound(scope) ? "" : scope;
  }, [projects, focusedSessionId]);

  const projectPath = useMemo(() => {
    if (!projectId) return "";
    return projects.find((p) => p.id === projectId)?.path || "";
  }, [projects, projectId]);

  const matchingChatSessionId = useMemo(() => {
    const sess = sessions.find((s) => s.id === focusedSessionId);
    if (!sess || sess.view !== "chat") return null;
    if (sess.adapterId === cliID || sess.agentCli === cliID) return sess.id;
    return null;
  }, [sessions, focusedSessionId, cliID]);

  const refreshLiveMcp = useCallback(
    async (force = false) => {
      setLiveLoading(true);
      try {
        const [statusRes, chatServers] = await Promise.all([
          McpStatus(projectId, cliID, force).catch(() => null),
          matchingChatSessionId
            ? ChatMcpServers(matchingChatSessionId).catch(() => null)
            : Promise.resolve(null),
        ]);
        setLiveStatus(statusRes);
        setSessionMcpServers(Array.isArray(chatServers) ? chatServers : null);
      } finally {
        setLiveLoading(false);
      }
    },
    [projectId, cliID, matchingChatSessionId],
  );

  const openServerEditor = (draft: McpServerDraft) => {
    setServerDraft(draft);
    setServerOpen(true);
  };

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [nextCaps, nextTools] = await Promise.all([
        GetAgentToolsCaps(cliID) as Promise<ToolsCaps>,
        ListAgentToolsIn(cliID, projectPath) as Promise<AgentToolItem[]>,
      ]);
      setCaps(nextCaps || null);
      setTools(Array.isArray(nextTools) ? nextTools : []);
    } catch (e: unknown) {
      toast.error(errorMessage(e, "Failed to load tools"));
    } finally {
      setLoading(false);
    }
  }, [cliID, projectPath]);

  useEffect(() => {
    if (!open) return;
    setTab(null);
    setCaps(null);
    setTools([]);
    setQuery("");
    setExpanded({});
    setShowAddMarketplace(false);
    setShowQuickInstall(false);
    setLiveStatus(null);
    setSessionMcpServers(null);
    void refresh();
  }, [open, refresh]);

  const liveServers = useMemo(() => {
    const byName = new Map<string, ChatMcpServer>();
    for (const s of sessionMcpServers || []) byName.set(s.name, s);

    const merged: LiveServer[] = (
      liveStatus?.servers || []
    ).map((s) => ({
      ...s,
      live: byName.get(s.name) || byName.get(s.agentName || ""),
    }));

    for (const s of sessionMcpServers || []) {
      if (merged.some((m) => m.name === s.name || m.agentName === s.name)) continue;
      merged.push({
        name: s.name,
        kind: "server",
        target: "",
        status: s.status,
        detail: s.detail,
        live: s,
      });
    }

    const q = query.trim().toLowerCase();
    if (!q) return merged;
    return merged.filter((s) =>
      [s.live?.label || s.name, s.plugin, s.target, s.kind, s.detail]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [liveStatus, sessionMcpServers, query]);

  const reconnectLiveServer = async (name: string) => {
    if (!matchingChatSessionId) return;
    setReconnecting(name);
    try {
      const res = await ChatMcpReconnect(matchingChatSessionId, name);
      if (!res?.ok) {
        toast.error(res?.error || "Could not reconnect MCP server");
      } else {
        toast.success(`Reconnected ${name}`);
      }
      await refreshLiveMcp(true);
    } catch (e: unknown) {
      toast.error(errorMessage(e, "Could not reconnect MCP server"));
    } finally {
      setReconnecting(null);
    }
  };

  const view = useMemo(() => deriveAgentToolsView(tools, caps, query), [tools, caps, query]);
  const tab = pickedTab ?? firstTab(view);
  const mcpScopes = caps?.mcpScopes ?? NO_SCOPES;
  const newServerScope: McpScope = projectPath && mcpScopes.includes("project") ? "project" : "user";
  const reportsLive = !!caps?.mcpStatus || !!matchingChatSessionId;

  useEffect(() => {
    if (!open || tab !== "mcp" || !reportsLive) return;
    void refreshLiveMcp(false);
  }, [open, tab, reportsLive, refreshLiveMcp]);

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
        scope: newServerScope,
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
      scope: newServerScope,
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
      description:
        tool.kind === "skill"
          ? "Its folder moves to the Trash."
          : `It goes from ${cliName}${tool.scope === "project" ? " in this project" : ""}.`,
      confirmLabel: "Remove",
      destructive: true,
    });
    if (!ok) return;
    await runBusy("Uninstall failed", async () => {
      if (tool.kind === "mcp") await RemoveMcpServer(cliID, tool.name, tool.scope || "user", projectPath);
      else await UninstallAgentTool(cliID, tool.kind, tool.id);
      toast.success("Removed");
      await refresh();
    });
  };

  const recheckPlugins = async () => {
    setRecheckingPlugins(true);
    try {
      await recheckPluginUpdates(cliID);
    } catch {
      // The status line shows the last answer; a failed recheck changes nothing.
    } finally {
      setRecheckingPlugins(false);
    }
  };

  const update = (tool: AgentToolItem) => {
    if (tool.managedBy) return Promise.resolve();
    return runBusy("Update failed", async () => {
      await UpdateAgentTool(cliID, tool.kind, tool.id);
      toast.success("Updated");
      await refresh();
      // A marketplace just refreshed can offer newer versions.
      if (tool.kind === "plugin" || tool.kind === "marketplace") void recheckPlugins();
    });
  };

  // One at a time: the CLI's install record isn't safe to change in parallel.
  const updateAllPlugins = async () => {
    setUpdatingAllPlugins(true);
    let updated = 0;
    const failed: string[] = [];
    try {
      for (const info of updatablePlugins(pluginUpdates.data)) {
        try {
          await UpdateAgentTool(cliID, "plugin", info.ref);
          updated++;
        } catch {
          failed.push(info.ref);
        }
      }
    } finally {
      setUpdatingAllPlugins(false);
    }
    if (updated > 0) toast.success(`Updated ${updated} ${updated === 1 ? "plugin" : "plugins"}`);
    if (failed.length > 0) toast.error(`Couldn't update ${failed.join(", ")}`);
    await refresh();
    void recheckPlugins();
  };

  const updateAllMarketplaces = async () => {
    setUpdatingMarketplaces(true);
    try {
      await UpdateAgentTool(cliID, "marketplace", "");
      toast.success("Marketplaces updated");
      await refresh();
      void recheckPlugins();
    } catch (e: unknown) {
      toast.error(errorMessage(e, "Update failed"));
    } finally {
      setUpdatingMarketplaces(false);
    }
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
                <DialogTitle className="flex items-center gap-3">
                  Tools
                  <ProviderPicker
                    className="font-normal"
                    providers={providers}
                    value={cliID}
                    defaultId={defaultAdapterId}
                    onChange={onPick}
                    manage={false}
                  />
                </DialogTitle>
              </DialogHeader>

              {loading && !caps ? (
                <div className="text-[12px] text-muted-foreground">Loading…</div>
              ) : !caps?.list ? (
                <div className="text-[12px] text-muted-foreground">{cliName} has no tools to manage here.</div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {view.hasPlugins ? (
                      <TabChip active={tab === "plugins"} onClick={() => setTab("plugins")}>
                        Plugins
                        <Count>{view.plugins.length}</Count>
                      </TabChip>
                    ) : null}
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
                      <PluginUpdateStatus
                        infos={pluginUpdates.data}
                        checking={recheckingPlugins || pluginUpdates.isFetching}
                        failed={pluginUpdates.isError}
                        updatingAll={updatingAllPlugins}
                        onRecheck={() => void recheckPlugins()}
                        onUpdateAll={caps.update ? () => void updateAllPlugins() : undefined}
                      />
                      {view.plugins.map((tool) => (
                        <AgentToolRow
                          key={`${tool.kind}:${tool.id}`}
                          latestVersion={latestFor(pluginUpdates.data, tool.id)}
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
                  <AgentToolsMcpTab
                    caps={caps}
                    rows={view.mcpRows}
                    busy={busy}
                    onAdd={() =>
                      openServerEditor({
                        name: "",
                        scope: newServerScope,
                        config: { type: "stdio", command: "", args: [], env: {} },
                      })
                    }
                    onBrowse={() => setDirectoryOpen(true)}
                    onInstallPackage={() => void installMcpb()}
                    onEdit={openServerEditor}
                    onRemove={(tool) => void uninstall(tool)}
                  >
                    {reportsLive ? (
                      <AgentToolsLiveServers
                        servers={liveServers}
                        checkedAt={liveStatus?.checkedAt ?? undefined}
                        error={liveStatus?.error}
                        loading={liveLoading}
                        reconnecting={reconnecting}
                        onCheck={() => void refreshLiveMcp(true)}
                        onReconnect={matchingChatSessionId ? (name) => void reconnectLiveServer(name) : undefined}
                      />
                    ) : null}
                  </AgentToolsMcpTab>
                ) : null}

                {tab === "marketplace" ? (
                  <AgentToolsMarketplaceTab
                    caps={caps}
                    loading={loading}
                    busy={busy}
                    sections={view.marketplaceSections}
                    installedIDs={view.installedIDs}
                    searching={query.trim() !== ""}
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
                    onUpdate={(tool) => void update(tool)}
                    onUpdateAll={caps.update ? () => void updateAllMarketplaces() : undefined}
                    updatingAll={updatingMarketplaces}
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
        scopes={mcpScopes}
        projectPath={projectPath}
        draft={serverDraft}
        onSaved={() => {
          void refresh();
          void refreshLiveMcp(true);
        }}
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
