import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ChevronDown,
  FolderOpen,
  Loader2,
  Puzzle,
  RotateCw,
  Settings2,
  SquareArrowOutUpRight,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { WithTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { errorText } from "./address";
import {
  addUnpackedExtension,
  browserExtensionsSupported,
  importExternalExtension,
  installExtensionFromStore,
  listExternalBrowserProfiles,
  listExternalExtensions,
  openBrowserExtensionPage,
  pickUnpackedExtensionFolder,
  refreshBrowserExtensions,
  reloadBrowserExtension,
  removeBrowserExtension,
  reportExtensionInstall,
  setBrowserExtensionEnabled,
  unsupportedExtensionNote,
  useBrowserExtensions,
  type BrowserExtension,
  type ExtensionInstallResult,
  type ExternalBrowserProfile,
  type ExternalExtension,
} from "./browserExtrasApi";

type ExtensionsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called after installing, toggling, reloading, or removing an extension. */
  onChanged?: () => void;
};

const ICON_BUTTON =
  "inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground disabled:pointer-events-none disabled:opacity-40";

function ExtensionIcon({ src }: { src?: string }) {
  return src ? (
    <img src={src} alt="" className="size-6 shrink-0 rounded object-contain" />
  ) : (
    <div className="flex size-6 shrink-0 items-center justify-center rounded bg-muted">
      <Puzzle className="size-3.5 text-muted-foreground" />
    </div>
  );
}

function IconAction({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <WithTooltip label={label}>
      <button
        type="button"
        aria-label={label}
        disabled={disabled}
        onClick={onClick}
        className={ICON_BUTTON}
      >
        {children}
      </button>
    </WithTooltip>
  );
}

function UnsupportedNote({ features }: { features?: string[] }) {
  const note = unsupportedExtensionNote(features);
  return note ? (
    <div className="line-clamp-2 text-[11px] text-amber-500 dark:text-amber-400" title={note}>
      {note}
    </div>
  ) : null;
}

/**
 * Browser extension manager: install from the Chrome Web Store, import from an
 * external Chromium browser profile, or load an unpacked folder on disk.
 */
export function ExtensionsDialog({ open, onOpenChange, onChanged }: ExtensionsDialogProps) {
  const installed = useBrowserExtensions();
  const [supported, setSupported] = useState<boolean | null>(null);
  const [storeInput, setStoreInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [profiles, setProfiles] = useState<ExternalBrowserProfile[]>([]);
  const [selectedProfile, setSelectedProfile] = useState<ExternalBrowserProfile | null>(null);
  const [externalList, setExternalList] = useState<ExternalExtension[] | null>(null);
  const [confirmRemoveKey, setConfirmRemoveKey] = useState<string | null>(null);

  const profileReqRef = useRef(0);

  useEffect(() => {
    if (!open) {
      profileReqRef.current += 1;
      setSelectedProfile(null);
      setExternalList(null);
      setConfirmRemoveKey(null);
      return;
    }
    let cancelled = false;
    void refreshBrowserExtensions();
    void browserExtensionsSupported()
      .then((ok) => {
        if (!cancelled) setSupported(ok);
      })
      .catch(() => {
        if (!cancelled) setSupported(false);
      });
    void listExternalBrowserProfiles()
      .then((res) => {
        if (!cancelled) setProfiles(res.profiles.filter((p) => p.extensionCount > 0));
      })
      .catch(() => {
        if (!cancelled) setProfiles([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const showProfileExtensions = (profile: ExternalBrowserProfile) => {
    const reqId = ++profileReqRef.current;
    setSelectedProfile(profile);
    setExternalList(null);
    void listExternalExtensions(profile.browserId, profile.dir)
      .then((list) => {
        if (profileReqRef.current === reqId) setExternalList(list);
      })
      .catch(() => {
        if (profileReqRef.current === reqId) setExternalList([]);
      });
  };

  const runInstall = async (
    label: string,
    fn: () => Promise<ExtensionInstallResult>
  ): Promise<boolean> => {
    setBusy(true);
    const pending = toast.loading(label);
    try {
      const res = await fn();
      toast.dismiss(pending);
      const added = reportExtensionInstall(res);
      if (added) onChanged?.();
      return added;
    } catch (e) {
      toast.dismiss(pending);
      toast.error(errorText(e, "Couldn't install extension"));
      return false;
    } finally {
      setBusy(false);
      await refreshBrowserExtensions();
      if (selectedProfile) showProfileExtensions(selectedProfile);
    }
  };

  const handleInstallStore = async () => {
    const input = storeInput.trim();
    if (!input) return;
    const ok = await runInstall("Downloading from the Chrome Web Store…", () =>
      installExtensionFromStore(input)
    );
    if (ok) setStoreInput("");
  };

  const handleLoadUnpacked = async () => {
    const dir = await pickUnpackedExtensionFolder();
    if (!dir) return;
    await runInstall("Loading unpacked extension…", () => addUnpackedExtension(dir));
  };

  const handleImportExternal = (ext: ExternalExtension) => {
    if (!selectedProfile) return;
    const { browserId, browserName, dir } = selectedProfile;
    void runInstall(`Importing ${ext.name} from ${browserName}…`, () =>
      importExternalExtension(browserId, dir, ext.id)
    );
  };

  const handleToggle = async (ext: BrowserExtension, enabled: boolean) => {
    try {
      await setBrowserExtensionEnabled(ext.key, enabled);
      await refreshBrowserExtensions();
      onChanged?.();
    } catch (e) {
      toast.error(errorText(e, "Couldn't update extension"));
    }
  };

  const handleReload = async (ext: BrowserExtension) => {
    try {
      const next = await reloadBrowserExtension(ext.key);
      await refreshBrowserExtensions();
      if (next?.error) toast.error(`${next.name} didn't start`, { description: next.error });
      else toast.success(`Reloaded ${ext.name}`);
      onChanged?.();
    } catch (e) {
      toast.error(errorText(e, "Couldn't reload extension"));
    }
  };

  const handleRemove = async (ext: BrowserExtension) => {
    try {
      await removeBrowserExtension(ext.key);
      setConfirmRemoveKey(null);
      await refreshBrowserExtensions();
      if (selectedProfile) showProfileExtensions(selectedProfile);
      onChanged?.();
    } catch (e) {
      toast.error(errorText(e, "Couldn't remove extension"));
    }
  };

  const handleOpenPage = async (ext: BrowserExtension, kind: "popup" | "options") => {
    try {
      await openBrowserExtensionPage(ext.key, kind);
    } catch (e) {
      toast.error(errorText(e, `Couldn't open ${ext.name}`));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[82vh] flex-col p-0" size="lg">
        <div className="shrink-0 border-b border-border/60 px-5 py-4">
          <DialogHeader>
            <DialogTitle>Browser extensions</DialogTitle>
            <DialogDescription>
              WebExtensions for the built-in browser. Installed extensions run across all browser tabs.
            </DialogDescription>
          </DialogHeader>
        </div>

        {supported === false ? (
          <div className="shrink-0 border-b border-border/60 bg-amber-500/10 px-5 py-2 text-[12px] text-amber-600 dark:text-amber-400">
            Native browser extensions require macOS 15.4 or newer.
          </div>
        ) : null}

        <div className="flex shrink-0 flex-col gap-2 border-b border-border/60 px-5 py-3">
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void handleInstallStore();
            }}
          >
            <Input
              value={storeInput}
              onChange={(e) => setStoreInput(e.target.value)}
              placeholder="Chrome Web Store link or extension ID"
              className="flex-1"
              disabled={busy}
            />
            <Button
              type="submit"
              disabled={busy || !storeInput.trim()}
            >
              {busy ? <Loader2 className="size-3.5 animate-spin" /> : null}
              Install
            </Button>
          </form>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 px-3 text-[12px]"
              disabled={busy}
              onClick={() => void handleLoadUnpacked()}
            >
              <FolderOpen className="size-3.5" />
              Load unpacked…
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 px-3 text-[12px]"
                  disabled={busy || profiles.length === 0}
                >
                  {profiles.length === 0 ? "No browser profiles with extensions" : "Import from browser"}
                  <ChevronDown className="size-3.5 opacity-70" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-64">
                {profiles.map((profile) => (
                  <DropdownMenuItem
                    key={`${profile.browserId}:${profile.dir}`}
                    onSelect={() => showProfileExtensions(profile)}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[12.5px]">
                        {profile.browserName} · {profile.name}
                      </div>
                      {profile.email ? (
                        <div className="truncate text-[11px] text-muted-foreground">
                          {profile.email}
                        </div>
                      ) : null}
                    </div>
                    <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                      {profile.extensionCount}
                    </span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {selectedProfile ? (
            <section className="border-b border-border/60 px-5 py-3">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-[11.5px] font-medium text-muted-foreground">
                  In {selectedProfile.browserName} ({selectedProfile.name})
                </h3>
                <button
                  type="button"
                  className="text-[11.5px] text-muted-foreground hover:text-foreground"
                  onClick={() => {
                    setSelectedProfile(null);
                    setExternalList(null);
                  }}
                >
                  Hide
                </button>
              </div>
              {externalList === null ? (
                <p className="py-2 text-[12px] text-muted-foreground">Looking for extensions…</p>
              ) : externalList.length === 0 ? (
                <p className="py-2 text-[12px] text-muted-foreground">
                  No extensions found in this profile.
                </p>
              ) : (
                <ul className="flex flex-col gap-1">
                  {externalList.map((ext) => (
                    <li key={ext.id} className="flex items-center gap-3 rounded-md px-1 py-1.5">
                      <ExtensionIcon src={ext.icon} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13px]">{ext.name}</div>
                        <div className="truncate text-[11.5px] text-muted-foreground">
                          {ext.description || ext.version}
                        </div>
                        <UnsupportedNote features={ext.unsupported} />
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2.5 text-[11.5px]"
                        disabled={busy}
                        onClick={() => handleImportExternal(ext)}
                      >
                        {ext.installed ? "Update" : "Add"}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ) : null}

          <section className="px-5 py-3">
            <h3 className="mb-2 text-[11.5px] font-medium text-muted-foreground">Installed</h3>
            {installed.length === 0 ? (
              <p className="py-6 text-center text-[12px] text-muted-foreground">
                No extensions installed. Install from the Chrome Web Store, import from Chrome /
                Arc / Brave / Edge, or load an unpacked folder.
              </p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {installed.map((ext) => {
                  const confirming = confirmRemoveKey === ext.key;
                  return (
                    <li
                      key={ext.key}
                      className={cn(
                        "flex items-center gap-3 rounded-md border border-border/40 bg-background/30 px-2.5 py-2",
                        !ext.enabled && "opacity-60"
                      )}
                    >
                      <ExtensionIcon src={ext.icon} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-[13px] font-medium">{ext.name}</span>
                          {ext.version ? (
                            <span className="shrink-0 text-[11px] text-muted-foreground">
                              {ext.version}
                            </span>
                          ) : null}
                          <span className="shrink-0 rounded bg-muted px-1.5 py-px text-[10px] text-muted-foreground">
                            {ext.sourceLabel}
                          </span>
                        </div>
                        {ext.error ? (
                          <div className="truncate text-[11.5px] text-destructive" title={ext.error}>
                            {ext.error}
                          </div>
                        ) : (
                          <div
                            className="truncate text-[11.5px] text-muted-foreground"
                            title={ext.source === "unpacked" ? ext.path : ext.description}
                          >
                            {ext.source === "unpacked" ? ext.path : ext.description}
                          </div>
                        )}
                        {!ext.error ? <UnsupportedNote features={ext.unsupported} /> : null}
                      </div>

                      {confirming ? (
                        <div className="flex shrink-0 items-center gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 px-2 text-[11.5px]"
                            onClick={() => setConfirmRemoveKey(null)}
                          >
                            Cancel
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            className="h-7 px-2 text-[11.5px]"
                            onClick={() => void handleRemove(ext)}
                          >
                            Remove
                          </Button>
                        </div>
                      ) : (
                        <div className="flex shrink-0 items-center gap-0.5">
                          {ext.popupUrl && ext.loaded ? (
                            <IconAction
                              label="Open popup"
                              onClick={() => void handleOpenPage(ext, "popup")}
                            >
                              <SquareArrowOutUpRight className="size-3.5" />
                            </IconAction>
                          ) : null}
                          {ext.optionsUrl && ext.loaded ? (
                            <IconAction
                              label="Options"
                              onClick={() => void handleOpenPage(ext, "options")}
                            >
                              <Settings2 className="size-3.5" />
                            </IconAction>
                          ) : null}
                          <IconAction
                            label="Reload"
                            disabled={!ext.enabled}
                            onClick={() => void handleReload(ext)}
                          >
                            <RotateCw className="size-3.5" />
                          </IconAction>
                          <IconAction
                            label="Remove"
                            onClick={() => setConfirmRemoveKey(ext.key)}
                          >
                            <Trash2 className="size-3.5" />
                          </IconAction>
                          <div className="ml-1">
                            <Switch
                              checked={ext.enabled}
                              onCheckedChange={(checked) => void handleToggle(ext, checked)}
                              aria-label={`${ext.enabled ? "Turn off" : "Turn on"} ${ext.name}`}
                            />
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
