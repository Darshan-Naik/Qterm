import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { confirm } from "@/lib/confirm";
import { errorMessage } from "@/lib/errorMessage";
import { formatTime } from "@/lib/formatTime";
import { cn } from "@/lib/utils";
import { currentScope, isUnbound } from "@/lib/sessions";
import { useUI } from "@/store/ui";
import { useInstalledAdapters } from "@/hooks/useInstalledAdapters";
import { ProviderPicker } from "@/features/provider-picker";
import {
  InstallMcpExtension,
  McpDirectoryDialog,
  McpServerDialog,
  type DirectoryEntry,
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
import type { ChatMcpServer, McpServerStatus, McpStatusResult } from "@/features/mcp/types";
import {
  GetAgentToolsCaps,
  InstallAgentTool,
  ListAgentToolsIn,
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
  cliID: openedCliID,
  cliName: openedCliName,
  open,
  onOpenChange,
}: {
  cliID: string;
  cliName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  // Opens on the agent whose Tools button was pressed; the header's picker
  // moves between agents without closing the dialog.
  const { adapters: toolAgents, defaultAdapterId } = useInstalledAdapters(open);
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => {
    if (open) setPicked(null);
  }, [open, openedCliID]);
  const cliID = picked ?? openedCliID;
  const cliName =
    toolAgents.find((a) => a.id === cliID)?.name || (cliID === openedCliID ? openedCliName : cliID);
  const toolOptions = useMemo(
    () => toolAgents.map((a) => ({ id: a.id, name: a.name || a.id })),
    [toolAgents],
  );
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
  const [liveStatus, setLiveStatus] = useState<McpStatusResult | null>(null);
  const [sessionMcpServers, setSessionMcpServers] = useState<ChatMcpServer[] | null>(null);
  const [liveLoading, setLiveLoading] = useState(false);
  const [reconnecting, setReconnecting] = useState<string | null>(null);
  const pluginUpdates = usePluginUpdates(cliID, open);
  const [recheckingPlugins, setRecheckingPlugins] = useState(false);
  const [updatingAllPlugins, setUpdatingAllPlugins] = useState(false);
  const projects = useUI((s) => s.projects);
  const sessions = useUI((s) => s.sessions);
  const focusedSessionId = useUI((s) => s.focusedSessionId);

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
    setTab("plugins");
    setQuery("");
    setExpanded({});
    setShowAddMarketplace(false);
    setShowQuickInstall(false);
    setLiveStatus(null);
    setSessionMcpServers(null);
    void refresh();
  }, [open, refresh]);

  useEffect(() => {
    if (!open || tab !== "mcp") return;
    void refreshLiveMcp(false);
  }, [open, tab, refreshLiveMcp]);

  const liveServers = useMemo(() => {
    const byName = new Map<string, ChatMcpServer>();
    for (const s of sessionMcpServers || []) byName.set(s.name, s);

    const merged: Array<McpServerStatus & { live?: ChatMcpServer }> = (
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
      if (tool.kind === "plugin") void recheckPlugins();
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
                {toolOptions.length > 1 ? (
                  <>
                    <DialogTitle className="sr-only">{cliName}</DialogTitle>
                    <ProviderPicker
                      providers={toolOptions}
                      value={cliID}
                      onChange={setPicked}
                      defaultProviderId={defaultAdapterId}
                      showManageLink={false}
                      className="self-start"
                    />
                  </>
                ) : (
                  <DialogTitle>{cliName}</DialogTitle>
                )}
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
                  <div>
                    <div className="flex flex-wrap items-center gap-2 border-b border-border/40 px-5 py-3">
                      <Button
                        size="md"
                        variant="secondary"
                        disabled={busy}
                        onClick={() =>
                          openServerEditor({
                            name: "",
                            scope: projectPath ? "project" : "user",
                            config: { type: "stdio", command: "", args: [], env: {} },
                          })
                        }
                      >
                        <Plus className="size-3.5" />
                        Add custom server
                      </Button>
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
                        "Add a custom server, browse the directory, or install a .mcpb package for this CLI.",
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

                    <div className="border-t border-border/50 px-5 py-4">
                      <div className="mb-2.5 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                            Live loaded MCP servers
                          </span>
                          {liveServers.length > 0 ? (
                            <span className="rounded bg-secondary/80 px-1.5 py-0.5 text-[10px] tabular-nums text-muted-foreground">
                              {liveServers.length}
                            </span>
                          ) : null}
                          {liveStatus?.checkedAt && !liveLoading ? (
                            <span className="text-[11px] text-muted-foreground/75">
                              Checked {formatTime(liveStatus.checkedAt)}
                            </span>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          className="inline-flex cursor-pointer items-center gap-1 text-[11.5px] text-muted-foreground hover:text-foreground disabled:opacity-50"
                          disabled={liveLoading}
                          onClick={() => void refreshLiveMcp(true)}
                        >
                          <RefreshCw className={cn("size-3", liveLoading && "animate-spin")} />
                          {liveLoading ? "Checking…" : "Check again"}
                        </button>
                      </div>

                      {liveStatus?.error ? (
                        <p className="mb-2 rounded-md border border-destructive/40 bg-destructive/10 px-2.5 py-1.5 text-[11.5px] text-destructive">
                          {liveStatus.error}
                        </p>
                      ) : null}

                      {liveLoading && liveServers.length === 0 ? (
                        <p className="text-[12px] text-muted-foreground">
                          Checking active MCP servers…
                        </p>
                      ) : !liveStatus?.supported && liveServers.length === 0 ? (
                        <p className="text-[12px] text-muted-foreground">
                          This CLI does not report live MCP server status.
                        </p>
                      ) : liveServers.length === 0 ? (
                        <p className="text-[12px] text-muted-foreground">
                          No live MCP servers loaded for this CLI.
                        </p>
                      ) : (
                        <div className="divide-y divide-border/40 overflow-hidden rounded-lg border border-border/50">
                          {liveServers.map((server) => {
                            const status = server.live?.status || server.status;
                            const label = server.live?.label || server.name;
                            const reconnectKey = server.agentName || server.name;
                            const canReconnect =
                              Boolean(matchingChatSessionId) &&
                              (status === "failed" ||
                                status === "needs-auth" ||
                                status === "unknown");
                            return (
                              <div
                                key={`${server.kind}:${reconnectKey}`}
                                className="flex items-start justify-between gap-3 px-3 py-2.5"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span
                                      aria-hidden
                                      className={cn(
                                        "size-1.5 shrink-0 rounded-full",
                                        status === "connected" && "bg-emerald-500",
                                        status === "needs-auth" && "bg-amber-500",
                                        status === "failed" && "bg-destructive",
                                        status !== "connected" &&
                                          status !== "needs-auth" &&
                                          status !== "failed" &&
                                          "bg-muted-foreground/50",
                                      )}
                                    />
                                    <span className="truncate text-[12.5px] font-medium">
                                      {label}
                                    </span>
                                    <span className="rounded bg-secondary/80 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                                      {server.kind}
                                    </span>
                                    {server.plugin ? (
                                      <span className="rounded bg-secondary/60 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                                        {server.plugin}
                                      </span>
                                    ) : null}
                                  </div>
                                  {server.target || server.detail || server.live?.detail ? (
                                    <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
                                      {server.live?.detail || server.detail || server.target}
                                    </p>
                                  ) : null}
                                </div>
                                <div className="flex shrink-0 items-center gap-2">
                                  <span
                                    className={cn(
                                      "text-[11px]",
                                      status === "connected" &&
                                        "text-emerald-600 dark:text-emerald-400",
                                      status === "needs-auth" &&
                                        "text-amber-600 dark:text-amber-400",
                                      status === "failed" && "text-destructive",
                                      status !== "connected" &&
                                        status !== "needs-auth" &&
                                        status !== "failed" &&
                                        "text-muted-foreground",
                                    )}
                                  >
                                    {status === "connected"
                                      ? "Connected"
                                      : status === "needs-auth"
                                        ? "Needs sign-in"
                                        : status === "failed"
                                          ? "Failed"
                                          : "Unknown"}
                                  </span>
                                  {canReconnect ? (
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      className="h-6 px-2 text-[11px]"
                                      disabled={reconnecting === reconnectKey}
                                      onClick={() => void reconnectLiveServer(reconnectKey)}
                                    >
                                      {reconnecting === reconnectKey ? "…" : "Reconnect"}
                                    </Button>
                                  ) : null}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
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
