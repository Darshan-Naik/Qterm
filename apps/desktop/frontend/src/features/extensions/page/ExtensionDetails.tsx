import { useState, type ReactNode } from "react";
import { FolderOpen, Link2, RefreshCw, ScrollText, ShieldAlert, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { WithTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { MarkdownView } from "@/components/markdown/MarkdownView";
import { AppExtensionReadme, RevealAppExtension } from "../api";
import { ExtensionSettings } from "../ExtensionSettings";
import {
  approveExtension,
  reloadExtension,
  removeExtension,
  setExtensionAutoUpdate,
  setExtensionEnabled,
} from "./actions";
import { ExtensionGallery } from "./ExtensionGallery";
import { ExtensionLogs } from "./ExtensionLogs";
import {
  BACKGROUND_LINE,
  SOURCE_LABEL,
  capabilityLabel,
  extensionLink,
  fromCatalog,
  needsApproval,
  summarize,
  switchLabel,
  type ExtensionItem,
} from "./model";
import { useQueryWhen } from "@/queries/useQueryWhen";

const BACKGROUND_LABEL: Record<string, string | null> = {
  none: null,
  running: "Background script running",
  stopped: "Background script starting",
  failed: "Background script stopped",
  "needs-approval": "Background script not allowed yet",
};

function IconAction({
  label,
  onClick,
  children,
  destructive,
  active,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
  destructive?: boolean;
  active?: boolean;
}) {
  return (
    <WithTooltip label={label}>
      <button
        type="button"
        aria-label={label}
        onClick={onClick}
        className={cn(
          "inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          destructive ? "hover:text-[color:var(--color-status-error)]" : "hover:text-accent-foreground",
          active && "bg-accent text-accent-foreground",
        )}
      >
        {children}
      </button>
    </WithTooltip>
  );
}

function Chip({ children, tone }: { children: ReactNode; tone?: "error" }) {
  return (
    <li
      className={cn(
        "rounded-full border border-border/60 px-2 py-0.5 text-[10.5px] text-muted-foreground",
        tone === "error" && "text-[color:var(--color-status-error)]",
      )}
    >
      {children}
    </li>
  );
}

function copyLink(id: string) {
  const link = extensionLink(id);
  void navigator.clipboard?.writeText(link).then(
    () => toast.success("Link copied", { description: link }),
    () => toast.error("Couldn't copy the link"),
  );
}

type ExtensionDetailsProps = {
  item: ExtensionItem | null;
  busy: boolean;
  onClose: () => void;
  onInstall: (item: ExtensionItem) => void;
};

export function ExtensionDetails({ item, busy, onClose, onInstall }: ExtensionDetailsProps) {
  const [logsFor, setLogsFor] = useState<string | null>(null);
  const installed = item?.installed ?? null;
  const manifest = item?.manifest ?? null;
  // The catalog's README when it is in the catalog, else the installed copy's.
  const readmeKind: "catalog" | "installed" | null = !item
    ? null
    : item.entry
      ? item.entry.hasReadme
        ? "catalog"
        : null
      : installed
        ? "installed"
        : null;
  const readmeKey = readmeKind === "catalog" ? item?.entry?.folder || "" : installed?.id || "";
  const readme = useQueryWhen(
    ["appext-readme", readmeKind || "", readmeKey, item?.entry?.sha || String(installed?.rev ?? "")],
    {
      fetcher: () => (readmeKind ? AppExtensionReadme(readmeKind, readmeKey) : Promise.resolve("")),
      enabled: readmeKind !== null,
      staleTime: 60_000,
      persist: false,
    },
  );

  const adds = summarize(manifest);
  const asks = manifest
    ? [...manifest.capabilities.map(capabilityLabel), ...(manifest.main && !installed ? [BACKGROUND_LINE] : [])]
    : [];
  const background = installed?.enabled && !installed.paused ? BACKGROUND_LABEL[installed.background] ?? null : null;
  const source = installed ? (SOURCE_LABEL[installed.source?.kind] ?? "Installed") : "In the catalog";
  const showLogs = installed !== null && logsFor === installed.id;

  return (
    <Dialog open={item !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="xl" className="max-h-[calc(100vh-4rem)] overflow-y-auto">
        {item ? (
          <div className="flex flex-col gap-4">
            <DialogHeader>
              <div className="flex min-w-0 items-baseline gap-2">
                <DialogTitle className="truncate">{item.name}</DialogTitle>
                {manifest?.version ? (
                  <span className="shrink-0 text-[12px] text-muted-foreground">{manifest.version}</span>
                ) : null}
              </div>
              <DialogDescription>{[manifest?.author, source].filter(Boolean).join(" · ")}</DialogDescription>
            </DialogHeader>

            <div className="flex flex-wrap items-center gap-2">
              {installed ? (
                <>
                  <Switch
                    checked={installed.enabled}
                    aria-label={`${item.name} on`}
                    onCheckedChange={(on) => setExtensionEnabled(installed, on)}
                  />
                  <span className="text-[12px] text-muted-foreground">{switchLabel(installed)}</span>
                  {fromCatalog(installed) ? (
                    <>
                      <Switch
                        className="ml-3"
                        checked={installed.autoUpdate !== false}
                        aria-label={`Auto-update ${item.name}`}
                        onCheckedChange={(on) => setExtensionAutoUpdate(installed, on)}
                      />
                      <span className="text-[12px] text-muted-foreground">Auto-update</span>
                    </>
                  ) : null}
                  {item.update ? (
                    <Button size="sm" className="ml-2" disabled={busy} onClick={() => onInstall(item)}>
                      Update to {item.entry?.manifest.version}
                    </Button>
                  ) : null}
                  <div className="ml-auto flex items-center gap-0.5">
                    {item.entry ? (
                      <IconAction label="Copy link" onClick={() => copyLink(item.id)}>
                        <Link2 className="size-3.5" />
                      </IconAction>
                    ) : null}
                    <IconAction label="Reload" onClick={() => void reloadExtension(installed)}>
                      <RefreshCw className="size-3.5" />
                    </IconAction>
                    <IconAction
                      label="Log"
                      active={showLogs}
                      onClick={() => setLogsFor(showLogs ? null : installed.id)}
                    >
                      <ScrollText className="size-3.5" />
                    </IconAction>
                    <IconAction
                      label="Show its folder"
                      onClick={() =>
                        void RevealAppExtension(installed.id).catch((e: unknown) =>
                          toast.error(e instanceof Error ? e.message : "Couldn't show its folder"),
                        )
                      }
                    >
                      <FolderOpen className="size-3.5" />
                    </IconAction>
                    <IconAction
                      label="Remove"
                      destructive
                      onClick={() => void removeExtension(installed).then((gone) => gone && onClose())}
                    >
                      <Trash2 className="size-3.5" />
                    </IconAction>
                  </div>
                </>
              ) : (
                <>
                  <Button size="sm" disabled={busy} onClick={() => onInstall(item)}>
                    Install
                  </Button>
                  {item.entry ? (
                    <div className="ml-auto flex items-center gap-0.5">
                      <IconAction label="Copy link" onClick={() => copyLink(item.id)}>
                        <Link2 className="size-3.5" />
                      </IconAction>
                    </div>
                  ) : null}
                </>
              )}
            </div>

            {installed?.error ? (
              <p className="rounded-md bg-[color:var(--color-status-error)]/10 px-2.5 py-1.5 text-[11.5px] text-[color:var(--color-status-error)]">
                {installed.error}
              </p>
            ) : null}

            {installed?.enabled && needsApproval(installed) ? (
              <div className="flex items-center gap-2 rounded-md bg-[color:var(--color-status-waiting)]/10 px-2.5 py-1.5">
                <ShieldAlert className="size-3.5 shrink-0 text-[color:var(--color-status-waiting)]" />
                <span className="min-w-0 flex-1 text-[11.5px] text-foreground/90">It asks for more than you allowed.</span>
                <Button size="sm" variant="outline" onClick={() => void approveExtension(installed)}>
                  Review
                </Button>
              </div>
            ) : null}

            {showLogs && installed ? <ExtensionLogs ext={installed} /> : null}

            {item.screenshots.length > 0 ? <ExtensionGallery key={item.id} screenshots={item.screenshots} /> : null}

            {manifest?.description ? (
              <p className="text-[12.5px] leading-relaxed text-foreground/90">{manifest.description}</p>
            ) : null}
            {adds ? <p className="-mt-2 text-[11.5px] text-muted-foreground">Adds {adds}</p> : null}

            {installed ? (
              installed.granted.length > 0 || background ? (
                <ul className="flex flex-wrap gap-1.5">
                  {installed.granted.map((cap) => (
                    <Chip key={cap}>{capabilityLabel(cap)}</Chip>
                  ))}
                  {background ? (
                    <Chip tone={installed.background === "failed" ? "error" : undefined}>{background}</Chip>
                  ) : null}
                </ul>
              ) : null
            ) : asks.length > 0 ? (
              <ul className="flex flex-wrap gap-1.5">
                {asks.map((ask) => (
                  <Chip key={ask}>{ask}</Chip>
                ))}
              </ul>
            ) : null}

            {installed?.enabled && installed.contributes?.settings?.length ? (
              <ExtensionSettings extensionId={installed.id} settings={installed.contributes.settings} />
            ) : null}

            {readme.data ? (
              <div className="border-t border-border/60 pt-2">
                <MarkdownView source={String(readme.data)} className="py-2 text-[13px]" />
              </div>
            ) : null}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
