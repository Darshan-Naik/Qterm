import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { confirm } from "@/lib/confirm";
import { cn } from "@/lib/utils";
import { PageTitle } from "@/features/settings/ui/PageTitle";
import { SectionLabel } from "@/features/settings/ui/SectionLabel";
import { SettingCard } from "@/features/settings/ui/SettingCard";
import {
  ApproveAppExtension,
  AppExtensionLogs,
  InstallAppExtension,
  InstallAppExtensionFromURL,
  ReloadAppExtension,
  SetAppExtensionEnabled,
  UninstallAppExtension,
} from "./api";
import { ExtensionSettings } from "./ExtensionSettings";
import { refreshExtensions, useAppExtensions } from "./store";
import type { ExtensionInfo, ExtensionLogLine } from "./types";

function sourceLabel(ext: ExtensionInfo) {
  const kind = ext.source?.kind || "";
  if (kind === "builtin") return "Built-in";
  if (kind === "user") return "Installed";
  if (kind === "link") return "Linked";
  if (kind === "url") return "From URL";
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
            onClick={async () => {
              const ok = await confirm({
                title: `Uninstall “${ext.name || ext.id}”?`,
                description: "The extension and its panels will be removed.",
                confirmLabel: "Uninstall",
                destructive: true,
              });
              if (!ok) return;
              await run("Uninstall", () => UninstallAppExtension(ext.id));
            }}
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

      {ext.enabled && ext.contributes?.settings?.length ? (
        <ExtensionSettings extensionId={ext.id} settings={ext.contributes.settings} />
      ) : null}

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
  const [url, setUrl] = useState("");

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

  const installURL = async () => {
    const next = url.trim();
    if (!next) {
      toast.error("Paste an https link to an extension zip.");
      return;
    }
    setBusy(true);
    try {
      const res = await InstallAppExtensionFromURL(next);
      if (!res?.ok) {
        toast.error(res?.error || "Install failed");
        return;
      }
      toast.success("Extension installed");
      setUrl("");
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
        Add panels, windows, and title-bar tools that run inside Qterm. Built-in extensions ship with
        the app; you can install more from a zip or an https link.
      </p>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="secondary"
          className="h-8 rounded-lg text-[12.5px]"
          disabled={busy}
          onClick={() => void install()}
        >
          Install from zip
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

      <div className="mb-6 flex flex-wrap items-center gap-2">
        <input
          type="url"
          placeholder="https://…/extension.zip"
          className="h-8 min-w-[16rem] flex-1 rounded-md border border-border/60 bg-background px-2 text-[12.5px]"
          value={url}
          disabled={busy}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void installURL();
          }}
        />
        <Button
          size="sm"
          variant="secondary"
          className="h-8 rounded-lg text-[12.5px]"
          disabled={busy}
          onClick={() => void installURL()}
        >
          Install from URL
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
