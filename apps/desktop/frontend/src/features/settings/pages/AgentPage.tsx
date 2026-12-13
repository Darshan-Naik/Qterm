import { useCallback, useEffect, useMemo, useState } from "react";
import { Call } from "@wailsio/runtime";
import { Copy, MoreHorizontal, RefreshCw, Unplug, Wrench } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
  DefaultAdapterID,
  InstallAgentCLI,
  ListAgentCLIs,
  SaveDefaultAdapterID,
  UninstallAgentCLI,
} from "../../../../wailsjs/go/main/App";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import { confirm } from "@/lib/confirm";
import { providerDescription } from "@/lib/providers";
import { invalidateAgentCLIs } from "@/queries";
import { saveNotifyPrefs, uiStore, useUI } from "@/store/ui";
import { AgentToolsPanel } from "../ui/AgentToolsPanel";
import { PageTitle } from "../ui/PageTitle";
import { SectionLabel } from "../ui/SectionLabel";
import { SettingCard } from "../ui/SettingCard";
import { SettingRow } from "../ui/SettingRow";

export type ProviderSessionView = "chat" | "cli";

const PROVIDER_DEFAULT_VIEW_KEY = "qterm.providerDefaultView";

const VIEW_OPTIONS: ReadonlyArray<{ value: ProviderSessionView; label: string }> = [
  { value: "chat", label: "Chat" },
  { value: "cli", label: "Terminal" },
];

function readProviderDefaultViews(): Record<string, ProviderSessionView> {
  try {
    const raw = window.localStorage.getItem(PROVIDER_DEFAULT_VIEW_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return {};
    const out: Record<string, ProviderSessionView> = {};
    for (const [id, val] of Object.entries(parsed)) {
      if (val === "chat" || val === "cli") out[id] = val;
      else if (val === "terminal") out[id] = "cli";
    }
    return out;
  } catch {
    return {};
  }
}

export function getProviderDefaultView(providerId: string): ProviderSessionView {
  return readProviderDefaultViews()[providerId] ?? "chat";
}

function saveProviderDefaultView(
  providerId: string,
  view: ProviderSessionView
): Record<string, ProviderSessionView> {
  const next = { ...readProviderDefaultViews(), [providerId]: view };
  try {
    window.localStorage.setItem(PROVIDER_DEFAULT_VIEW_KEY, JSON.stringify(next));
  } catch {
    /* ignore storage failures */
  }
  return next;
}

type CLIFeatures = {
  chat?: boolean;
  resume?: boolean;
  fork?: boolean;
};

type CLIInfo = {
  id: string;
  name: string;
  available: boolean;
  path: string;
  installed: boolean;
  version?: string;
  expectedVersion?: string;
  outdated?: boolean;
  features?: CLIFeatures;
};

async function fetchDisabledProviders(): Promise<Record<string, boolean>> {
  try {
    const raw = (await Call.ByName("main.App.DisabledProviders")) as Record<string, boolean> | null;
    return raw ?? {};
  } catch {
    return {};
  }
}

async function setProviderEnabledRemote(
  id: string,
  enabled: boolean
): Promise<Record<string, boolean>> {
  const raw = (await Call.ByName(
    "main.App.SetProviderEnabled",
    id,
    enabled
  )) as Record<string, boolean> | null;
  return raw ?? {};
}

function capabilitiesFor(cli: CLIInfo): string[] {
  const out: string[] = [];
  if (cli.features?.chat) out.push("Chat");
  if (cli.features?.resume) out.push("Resume");
  if (cli.features?.fork) out.push("Fork");
  if (cli.installed) out.push("Tools");
  return out;
}

function sameList(a: CLIInfo[], b: CLIInfo[]) {
  return (
    a.length === b.length &&
    a.every(
      (p, i) =>
        p.id === b[i].id &&
        p.available === b[i].available &&
        p.installed === b[i].installed &&
        p.outdated === b[i].outdated &&
        p.version === b[i].version &&
        p.expectedVersion === b[i].expectedVersion &&
        p.path === b[i].path
    )
  );
}

export function AgentPage() {
  const notifyAgent = useUI((s) => s.notifyAgent);
  const [clis, setClis] = useState<CLIInfo[]>([]);
  const [disabledMap, setDisabledMap] = useState<Record<string, boolean>>({});
  const [providerViews, setProviderViews] = useState<Record<string, ProviderSessionView>>(
    readProviderDefaultViews
  );
  const [defaultAdapter, setDefaultAdapter] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [toolsOpen, setToolsOpen] = useState<string | null>(null);

  const refresh = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    try {
      const [rawList, disabled, def] = await Promise.all([
        ListAgentCLIs().then((l) => ((l as CLIInfo[]) || []).filter((c) => c.id !== "plain")),
        fetchDisabledProviders(),
        DefaultAdapterID().catch(() => ""),
      ]);
      setClis((prev) => (sameList(prev, rawList) ? prev : rawList));
      setDisabledMap(disabled);
      setDefaultAdapter(def || "");
      setToolsOpen((open) =>
        open && rawList.some((c) => c.id === open && c.installed) ? open : null
      );
    } finally {
      setLoading(false);
      if (manual) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void refresh();

    const onFocus = () => void refresh();
    const onVisibility = () => {
      if (document.visibilityState === "visible") void refresh();
    };

    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    const poll = window.setInterval(() => {
      if (!document.hidden) void refresh();
    }, 5000);

    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearInterval(poll);
    };
  }, [refresh]);

  const detected = useMemo(() => clis.filter((c) => c.available || c.installed), [clis]);
  const missing = useMemo(() => clis.filter((c) => !c.available && !c.installed), [clis]);

  const enabledDetectedCount = useMemo(
    () => detected.filter((c) => !disabledMap[c.id]).length,
    [detected, disabledMap]
  );

  const toggleEnabled = async (cli: CLIInfo, next: boolean) => {
    setBusy(cli.id);
    try {
      const updated = await setProviderEnabledRemote(cli.id, next);
      setDisabledMap(updated);
      invalidateAgentCLIs();
      await refresh();
      if (next) {
        toast.success(`${cli.name} enabled`);
      } else {
        toast.message(`${cli.name} disabled`);
      }
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Could not update provider"));
    } finally {
      setBusy(null);
    }
  };

  const makeDefault = async (cli: CLIInfo) => {
    setBusy(cli.id);
    try {
      await SaveDefaultAdapterID(cli.id);
      setDefaultAdapter(cli.id);
      setDisabledMap((prev) => {
        if (!prev[cli.id]) return prev;
        const next = { ...prev };
        delete next[cli.id];
        return next;
      });
      invalidateAgentCLIs();
      toast.success(`${cli.name} set as default`);
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Could not set default"));
    } finally {
      setBusy(null);
    }
  };

  const reconnect = async (cli: CLIInfo, label = "Updated") => {
    setBusy(cli.id);
    try {
      await InstallAgentCLI(cli.id);
      invalidateAgentCLIs();
      await refresh();
      toast.success(`${cli.name} ${label.toLowerCase()}`);
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Setup failed"));
    } finally {
      setBusy(null);
    }
  };

  const disconnect = async (cli: CLIInfo) => {
    const ok = await confirm({
      title: `Disconnect ${cli.name} hooks?`,
      description: "Live terminal status hooks for this CLI will be removed.",
      confirmLabel: "Disconnect",
      destructive: true,
    });
    if (!ok) return;
    setBusy(cli.id);
    try {
      await UninstallAgentCLI(cli.id);
      invalidateAgentCLIs();
      if (toolsOpen === cli.id) setToolsOpen(null);
      await refresh();
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Disconnect failed"));
    } finally {
      setBusy(null);
    }
  };

  const toolsCLI = useMemo(
    () => (toolsOpen ? clis.find((c) => c.id === toolsOpen) : undefined),
    [clis, toolsOpen]
  );

  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-4">
        <PageTitle>Providers</PageTitle>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-7 gap-1.5 text-xs text-muted-foreground"
          disabled={refreshing}
          onClick={() => void refresh(true)}
        >
          <RefreshCw className={cn("size-3.5", refreshing && "animate-spin")} />
          Rescan
        </Button>
      </div>

      <p className="mb-6 max-w-xl text-[12.5px] leading-relaxed text-muted-foreground">
        Installed agents are detected and connected automatically. Switch providers anytime from the
        model picker in any session.
      </p>

      <SectionLabel>Detected</SectionLabel>
      <SettingCard>
        {loading && clis.length === 0 ? (
          <div className="px-4 py-5 text-[12.5px] text-muted-foreground">Scanning installed CLIs…</div>
        ) : detected.length === 0 ? (
          <div className="px-4 py-5 text-[12.5px] text-muted-foreground">
            No supported agent CLIs found on PATH yet. Install one below and click Rescan.
          </div>
        ) : (
          detected.map((cli) => {
            const enabled = !disabledMap[cli.id];
            const isDefault = enabled && defaultAdapter === cli.id;
            const canDisable = enabledDetectedCount > 1;
            const working = busy === cli.id;
            const caps = capabilitiesFor(cli);
            const blurb = providerDescription(cli.id);

            const status = !enabled
              ? { label: "Disabled", tone: "muted" as const }
              : cli.installed && cli.outdated
                ? { label: "Update available", tone: "warn" as const }
                : cli.installed
                  ? { label: "Ready", tone: "ok" as const }
                  : { label: "Ready", tone: "ok" as const };

            return (
              <div
                key={cli.id}
                className={cn(
                  "border-b border-border/40 px-4 py-3.5 transition-colors last:border-b-0",
                  isDefault && "bg-primary/[0.04]"
                )}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className={cn("flex min-w-0 flex-1 items-start gap-3", !enabled && "opacity-55")}>
                    <div className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md bg-muted/60">
                      <AgentIcon agent={cli.id} className="size-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[13px] font-medium leading-snug">{cli.name}</span>
                        <code className="rounded bg-muted/60 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                          {cli.id}
                        </code>
                        {isDefault ? (
                          <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
                            Default
                          </span>
                        ) : null}
                        <span
                          className={cn(
                            "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-medium",
                            status.tone === "ok" && "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400",
                            status.tone === "warn" && "bg-amber-500/12 text-amber-600 dark:text-amber-400",
                            status.tone === "muted" && "bg-muted text-muted-foreground"
                          )}
                        >
                          <span
                            className={cn(
                              "size-1.5 rounded-full",
                              status.tone === "ok" && "bg-emerald-500 dark:bg-emerald-400",
                              status.tone === "warn" && "bg-amber-500 dark:bg-amber-400",
                              status.tone === "muted" && "bg-muted-foreground/50"
                            )}
                          />
                          {status.label}
                        </span>
                      </div>
                      {blurb ? (
                        <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
                          {blurb}
                        </p>
                      ) : null}
                      {caps.length > 0 ? (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {caps.map((cap) => (
                            <span
                              key={cap}
                              className="rounded border border-border/60 px-1.5 py-0.5 text-[10px] text-muted-foreground"
                            >
                              {cap}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  </div>
                  <Switch
                    checked={enabled}
                    disabled={working || (enabled && !canDisable)}
                    aria-label={`Enable ${cli.name}`}
                    onCheckedChange={(next) => void toggleEnabled(cli, next)}
                  />
                </div>

                {enabled ? (
                  <div className="mt-3 space-y-2.5 pl-9">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {cli.features?.chat !== false ? (
                        <div className="flex items-center gap-2.5">
                          <span className="text-[11.5px] text-muted-foreground">
                            Default session view
                          </span>
                          <div
                            role="radiogroup"
                            aria-label={`Default session view for ${cli.name}`}
                            className="inline-flex items-center rounded-md border border-border/60 bg-secondary/40 p-0.5"
                          >
                            {VIEW_OPTIONS.map((opt) => {
                              const currentView = providerViews[cli.id] ?? "chat";
                              const active = currentView === opt.value;
                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  role="radio"
                                  aria-checked={active}
                                  onClick={() =>
                                    setProviderViews(saveProviderDefaultView(cli.id, opt.value))
                                  }
                                  className={cn(
                                    "cursor-pointer rounded px-2 py-0.5 text-[11px] font-medium transition-colors",
                                    active
                                      ? "bg-background text-foreground shadow-xs"
                                      : "text-muted-foreground hover:text-foreground"
                                  )}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ) : (
                        <span className="text-[11.5px] text-muted-foreground">
                          Opens in Terminal — chat view is unavailable for this provider.
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        {!isDefault ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 text-[11.5px]"
                            disabled={working}
                            onClick={() => void makeDefault(cli)}
                          >
                            Set as default
                          </Button>
                        ) : null}
                        {cli.installed && cli.outdated ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            className="h-7 text-[11.5px]"
                            disabled={working}
                            onClick={() => void reconnect(cli, "Updated")}
                          >
                            {working ? "Updating…" : "Update integration"}
                          </Button>
                        ) : null}
                        {!cli.installed && cli.available ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            className="h-7 text-[11.5px]"
                            disabled={working}
                            onClick={() => void reconnect(cli, "Connected")}
                          >
                            {working ? "Setting up…" : "Finish setup"}
                          </Button>
                        ) : null}
                      </div>

                      <div className="flex items-center gap-1">
                        {cli.installed ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-7 gap-1.5 px-2 text-[11.5px] text-muted-foreground"
                            disabled={working}
                            onClick={() => setToolsOpen(cli.id)}
                          >
                            <Wrench className="size-3" />
                            Tools
                          </Button>
                        ) : null}
                        <DropdownMenu modal={false}>
                          <DropdownMenuTrigger asChild>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="size-7 text-muted-foreground"
                              disabled={working}
                              aria-label={`${cli.name} options`}
                            >
                              <MoreHorizontal className="size-3.5" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="min-w-[11rem]">
                            <DropdownMenuItem
                              disabled={working || !cli.available}
                              onSelect={() => void reconnect(cli, "Reconnected")}
                            >
                              <RefreshCw className="size-3.5 opacity-70" />
                              Reconnect hooks
                            </DropdownMenuItem>
                            {cli.path ? (
                              <DropdownMenuItem
                                onSelect={() => {
                                  void navigator.clipboard.writeText(cli.path).then(
                                    () => toast.success("CLI path copied"),
                                    () => toast.error("Could not copy path")
                                  );
                                }}
                              >
                                <Copy className="size-3.5 opacity-70" />
                                Copy CLI path
                              </DropdownMenuItem>
                            ) : null}
                            {cli.installed ? (
                              <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  disabled={working}
                                  className="text-destructive focus:bg-destructive/10 focus:text-destructive"
                                  onSelect={() => void disconnect(cli)}
                                >
                                  <Unplug className="size-3.5 opacity-70" />
                                  Disconnect hooks
                                </DropdownMenuItem>
                              </>
                            ) : null}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </SettingCard>

      {missing.length > 0 ? (
        <div className="mt-6">
          <SectionLabel>Not installed</SectionLabel>
          <SettingCard>
            {missing.map((cli) => (
              <div
                key={cli.id}
                className="flex items-center gap-3 border-b border-border/40 px-4 py-2.5 opacity-65 last:border-b-0"
              >
                <div className="flex size-5 shrink-0 items-center justify-center">
                  <AgentIcon agent={cli.id} className="size-3.5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[12.5px] font-medium">{cli.name}</span>
                    <code className="rounded bg-muted/60 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                      {cli.id}
                    </code>
                  </div>
                </div>
                <span className="shrink-0 text-[11px] text-muted-foreground">Not on PATH</span>
              </div>
            ))}
          </SettingCard>
        </div>
      ) : null}

      <div className="mt-6">
        <SectionLabel>Notifications</SectionLabel>
        <SettingCard>
          <SettingRow
            title="Agent status alerts"
            description="Notify when an agent finishes or needs input in the background."
            control={
              <Switch
                checked={notifyAgent}
                onCheckedChange={(on) => {
                  const s = uiStore.get();
                  void saveNotifyPrefs(on, s.notifyCommand, s.notifyCommandMinSec);
                }}
              />
            }
          />
        </SettingCard>
      </div>

      {toolsCLI ? (
        <AgentToolsPanel
          cliID={toolsCLI.id}
          cliName={toolsCLI.name}
          open={!!toolsOpen}
          onOpenChange={(next) => setToolsOpen(next ? toolsCLI.id : null)}
        />
      ) : null}
    </div>
  );
}
