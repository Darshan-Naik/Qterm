import { useEffect, useMemo, useState } from "react";
import { FileArchive, FolderOpen, FolderSymlink, Link2, Plus, Power, Puzzle, RefreshCw, Search } from "lucide-react";
import { toast } from "sonner";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { WithTooltip } from "@/components/ui/tooltip";
import { prompt } from "@/lib/prompt";
import { cn } from "@/lib/utils";
import { PageTitle } from "@/features/settings/ui/PageTitle";
import { PillSelect } from "@/features/settings/ui/PillSelect";
import { PickFolder } from "../../../wailsjs/go/main/App";
import {
  InstallAppExtension,
  InstallAppExtensionFromCatalog,
  InstallAppExtensionFromFolder,
  InstallAppExtensionFromURL,
  SetAppExtensionsPaused,
  UpdateAppExtension,
} from "./api";
import { reportInstall } from "./page/actions";
import { ExtensionCard } from "./page/ExtensionCard";
import { ExtensionDetails } from "./page/ExtensionDetails";
import { buildItems, matchesQuery, type ExtensionItem } from "./page/model";
import { refreshCatalog, useCatalog } from "./page/useCatalog";
import { setLinkedExtension, useLinkedExtension } from "./runtimeStore";
import { refreshExtensions, useAppExtensions, useAssetBase } from "./store";
import type { InstallAppExtensionResult } from "./types";

type Filter = "all" | "installed" | "available";

const GRID = "grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3";
const HEADING = "mb-2 px-1 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground";

/** Installed extensions first, the rest of the catalog under them. */
export function ExtensionsPage() {
  const extensions = useAppExtensions();
  const base = useAssetBase();
  const catalog = useCatalog();
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [openId, setOpenId] = useState<string | null>(null);

  const entries = catalog.data.entries;
  const items = useMemo(() => buildItems(extensions, entries, base), [extensions, entries, base]);
  const shown = items.filter((item) => matchesQuery(item, query));
  const installed = shown.filter((item) => item.installed);
  const available = shown.filter((item) => !item.installed);
  // Looked up every render, so the dialog follows an install or update.
  const open = items.find((item) => item.id === openId) ?? null;
  const catalogError = catalog.data.error;

  // A qterm://extension/<id> link: open it once it is on the page; not found
  // once the catalog has answered, it says so.
  const linkedId = useLinkedExtension();
  const linkedFound = linkedId !== null && items.some((item) => item.id === linkedId);
  const catalogSettled = catalog.settled && !catalog.fetching;
  useEffect(() => {
    if (linkedId === null) return;
    if (linkedFound) {
      setOpenId(linkedId);
      setLinkedExtension(null);
    } else if (catalogSettled) {
      toast.error("Extension not found", { description: linkedId });
      setLinkedExtension(null);
    }
  }, [linkedId, linkedFound, catalogSettled]);

  const run = async (install: () => Promise<InstallAppExtensionResult>, verb?: string) => {
    setBusy(true);
    try {
      reportInstall(await install(), verb);
      await refreshExtensions();
    } catch (e) {
      toast.error("Couldn't install the extension", { description: e instanceof Error ? e.message : undefined });
    } finally {
      setBusy(false);
    }
  };

  const installItem = (item: ExtensionItem) => {
    if (item.installed && item.update) void run(() => UpdateAppExtension(item.id), "Updated");
    else if (item.entry) void run(() => InstallAppExtensionFromCatalog(item.entry!.folder));
  };

  const installFromFolder = async (link: boolean) => {
    const folder = (await PickFolder().catch(() => ""))?.trim();
    if (folder) await run(() => InstallAppExtensionFromFolder(folder, link));
  };

  const installFromLink = async () => {
    const url = await prompt({
      title: "Install from a link",
      description: "A link to a zip, or a GitHub repository.",
      placeholder: "https://github.com/owner/extension",
      confirmLabel: "Continue",
    });
    if (url?.trim()) await run(() => InstallAppExtensionFromURL(url.trim()));
  };

  const grid = (list: ExtensionItem[]) => (
    <div className={GRID}>
      {list.map((item) => (
        // One bad manifest must not cost the page its other switches.
        <ErrorBoundary
          key={item.id}
          name={`The ${item.name} card`}
          resetKey={item.installed?.rev}
          fallback={() => (
            <p className="rounded-xl border border-border/60 p-3 text-[12px] text-muted-foreground">
              {item.name} can't be shown
            </p>
          )}
        >
          <ExtensionCard item={item} busy={busy} onOpen={(p) => setOpenId(p.id)} onInstall={installItem} />
        </ErrorBoundary>
      ))}
    </div>
  );

  const showInstalled = filter !== "available" && installed.length > 0;
  const showAvailable = filter !== "installed" && available.length > 0;
  const showError = filter !== "installed" && Boolean(catalogError);

  return (
    <div>
      <PageTitle>Extensions</PageTitle>
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              controlSize="sm"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search extensions"
              aria-label="Search extensions"
              className="pl-8"
            />
          </div>
          <PillSelect
            controlSize="sm"
            value={filter}
            onChange={(v) => setFilter(v as Filter)}
            options={[
              { value: "all", label: "All" },
              { value: "installed", label: `Installed ${extensions.length}` },
              { value: "available", label: "Not installed" },
            ]}
          />
          <WithTooltip label="Refresh the catalog">
            <Button
              size="icon"
              variant="ghost"
              aria-label="Refresh the catalog"
              onClick={() => void refreshCatalog().catch(() => undefined)}
            >
              <RefreshCw className={cn("size-3.5", catalog.fetching && "animate-spin")} />
            </Button>
          </WithTooltip>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="md" variant="outline" disabled={busy} className="gap-1.5">
                <Plus className="size-3.5" />
                Add
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuItem onSelect={() => void run(() => InstallAppExtension())}>
                <FileArchive className="size-3.5" />
                From a zip…
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void installFromLink()}>
                <Link2 className="size-3.5" />
                From a link…
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void installFromFolder(false)}>
                <FolderOpen className="size-3.5" />
                From a folder…
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void installFromFolder(true)}>
                <FolderSymlink className="size-3.5" />
                Link a folder…
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-[11px] font-normal">
                Or ask the agent for an extension for this app.
              </DropdownMenuLabel>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {extensions.some((ext) => ext.paused) ? (
          <div className="flex items-center gap-2.5 rounded-xl border border-border/60 bg-card/40 px-3 py-2.5">
            <Power className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 text-[12.5px]">All extensions are off</span>
            <Button size="sm" onClick={() => void SetAppExtensionsPaused(false)}>
              Turn on
            </Button>
          </div>
        ) : null}

        {showInstalled ? (
          <section>
            <h3 className={HEADING}>Installed</h3>
            {grid(installed)}
          </section>
        ) : null}

        {showAvailable || showError ? (
          <section>
            <h3 className={HEADING}>Catalog</h3>
            {showAvailable ? grid(available) : null}
            {showError ? (
              <p className={cn("px-1 text-[11.5px] text-muted-foreground", showAvailable && "mt-3")}>{catalogError}</p>
            ) : null}
          </section>
        ) : null}

        {!showInstalled && !showAvailable && !showError ? (
          <div className="flex flex-col items-center gap-2 py-12 text-[12.5px] text-muted-foreground">
            <Puzzle className="size-6 opacity-40" />
            {query.trim() ? "No extensions match." : "No extensions here yet."}
          </div>
        ) : null}

        <ExtensionDetails item={open} busy={busy} onClose={() => setOpenId(null)} onInstall={installItem} />
      </div>
    </div>
  );
}
