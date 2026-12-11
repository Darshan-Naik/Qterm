import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { PageTitle } from "@/features/settings/ui/PageTitle";
import { SectionLabel } from "@/features/settings/ui/SectionLabel";
import { SettingCard } from "@/features/settings/ui/SettingCard";
import {
  ApproveAppExtension,
  AppExtensionLogs,
  InstallAppExtension,
  ReloadAppExtension,
  SetAppExtensionEnabled,
  UninstallAppExtension,
} from "./api";
import { refreshExtensions, useAppExtensions } from "./store";
import type { ExtensionInfo, ExtensionLogLine } from "./types";

function sourceLabel(ext: ExtensionInfo) {
  const kind = ext.source?.kind || "";
  if (kind === "builtin") return "Built-in";
  if (kind === "user") return "Installed";
  if (kind === "link") return "Linked";
  return kind || "Extension";
}

function backgroundLabel(bg: string) {
  switch (bg) {
    case "running":
      return "Background running";
    case "stopped":
      return "Background stopped";
    case "needs-approval":
      return "Needs background approval";
    case "failed":
      return "Background failed";
    case "none":
      return "No background script";
    default:
      return bg || "";
  }
}

function ExtensionRow({
  ext,
  busy,
  setBusy,
}: {
  ext: ExtensionInfo;
  busy: boolean;
  setBusy: (v: boolean) => void;
}) {
  const [logsOpen, setLogsOpen] = useState(false);
  const [logs, setLogs] = useState<ExtensionLogLine[] | null>(null);

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
      await refreshExtensions();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : String(e || `${label} failed`));
    } finally {
      setBusy(false);
    }
  };

  const loadLogs = async () => {
    const next = !logsOpen;
    setLogsOpen(next);
    if (!next) return;
    try {
      const lines = await AppExtensionLogs(ext.id);
      setLogs(Array.isArray(lines) ? lines : ext.logs || []);
    } catch {
      setLogs(ext.logs || []);
    }
  };

  return (
    <div className="px-4 py-3.5">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="text-[13px] font-medium">{ext.name || ext.id}</span>
            {ext.version ? (
              <span className="text-[11px] text-muted-foreground">v{ext.version}</span>
            ) : null}
            <span className="text-[11px] text-muted-foreground">{sourceLabel(ext)}</span>
          </div>
          {ext.description ? (
            <p className="mt-0.5 text-[12px] leading-snug text-muted-foreground">{ext.description}</p>
          ) : null}
          {ext.error ? (
            <p className="mt-1 text-[12px] text-destructive">{ext.error}</p>
          ) : null}
          <p className="mt-1 text-[11.5px] text-muted-foreground/80">
            {backgroundLabel(ext.background)}
            {ext.author ? ` · ${ext.author}` : ""}
          </p>
        </div>
        <Switch
          checked={!!ext.enabled}
          disabled={busy}
          onCheckedChange={(on) =>
            void run("Enable", () => SetAppExtensionEnabled(ext.id, on))
          }
        />
      </div>

      <div className="mt-2.5 flex flex-wrap gap-1.5">
        <Button
          size="sm"
          variant="ghost"
          className="h-7 rounded-md px-2 text-[12px]"
          disabled={busy}
          onClick={() => void run("Reload", () => ReloadAppExtension(ext.id))}
        >
          Reload
        </Button>
        {ext.background === "needs-approval" ? (
          <Button
            size="sm"
            variant="secondary"
            className="h-7 rounded-md px-2 text-[12px]"
            disabled={busy}
            onClick={() => void run("Approve", () => ApproveAppExtension(ext.id))}
          >
            Approve background
          </Button>
        ) : null}
        {ext.source?.kind !== "builtin" ? (
          <Button
            size="sm"
            variant="ghost"
            className="h-7 rounded-md px-2 text-[12px] text-destructive hover:text-destructive"
            disabled={busy}
            onClick={() => void run("Uninstall", () => UninstallAppExtension(ext.id))}
          >
            Uninstall
          </Button>
        ) : null}
        <Button
          size="sm"
          variant="ghost"
          className="h-7 rounded-md px-2 text-[12px]"
          disabled={busy}
          onClick={() => void loadLogs()}
        >
          <ChevronRight
            className={cn("mr-0.5 size-3.5 transition-transform", logsOpen && "rotate-90")}
          />
          Logs
        </Button>
      </div>

      {logsOpen ? (
        <pre className="mt-2 max-h-40 overflow-auto rounded-lg bg-secondary/40 p-2 font-mono text-[11px] leading-relaxed text-muted-foreground">
          {(logs || []).length === 0
            ? "No log lines yet."
            : (logs || [])
                .map((l) => {
                  const t = l.ts ? new Date(l.ts).toLocaleTimeString() : "";
                  return `${t} [${l.level || "info"}] ${l.text}`;
                })
                .join("\n")}
        </pre>
      ) : null}
    </div>
  );
}

export function ExtensionsPage() {
  const extensions = useAppExtensions();
  const [busy, setBusy] = useState(false);

  const install = async () => {
    setBusy(true);
    try {
      const res = await InstallAppExtension();
      if (!res?.ok) {
        if (res?.error) toast.error(res.error);
        return;
      }
      toast.success("Extension installed");
      await refreshExtensions();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : String(e || "Install failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageTitle>Extensions</PageTitle>
      <p className="mb-6 max-w-xl text-[12.5px] leading-relaxed text-muted-foreground">
        Add panels and title-bar tools that run inside Qterm. Built-in extensions ship with the app;
        you can install more from a folder or archive.
      </p>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="secondary"
          className="h-8 rounded-lg text-[12.5px]"
          disabled={busy}
          onClick={() => void install()}
        >
          Install extension
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="h-8 text-[12.5px] text-muted-foreground"
          disabled={busy}
          onClick={() => void refreshExtensions()}
        >
          Refresh
        </Button>
      </div>

      <SectionLabel>Installed</SectionLabel>
      <SettingCard>
        {extensions.length === 0 ? (
          <div className="px-4 py-8 text-[12.5px] text-muted-foreground">
            No extensions yet. Install one, or wait for built-ins to load.
          </div>
        ) : (
          <div className="divide-y divide-border/50">
            {extensions.map((ext) => (
              <ExtensionRow key={ext.id} ext={ext} busy={busy} setBusy={setBusy} />
            ))}
          </div>
        )}
      </SettingCard>
    </div>
  );
}
