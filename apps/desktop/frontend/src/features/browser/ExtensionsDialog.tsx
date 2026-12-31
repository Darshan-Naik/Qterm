import { useEffect, useRef, useState } from "react";
import { ChevronDown, FolderOpen, Loader2, Puzzle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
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
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { errorText } from "./address";
import {
  addUnpackedExtension,
  browserExtensionsSupported,
  importExternalExtension,
  installExtensionFromStore,
  listExternalBrowserProfiles,
  listExternalExtensions,
  pickUnpackedExtensionFolder,
  refreshBrowserExtensions,
  reportExtensionInstall,
  useBrowserExtensions,
  type ExtensionInstallResult,
  type ExternalBrowserProfile,
  type ExternalExtension,
} from "./browserExtrasApi";
import { ExtensionRow } from "./ExtensionRow";
import { ExternalExtensions } from "./ExternalExtensions";

type ExtensionsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called after installing, toggling, reloading, or removing an extension. */
  onChanged?: () => void;
};

/**
 * Browser extension manager: install from the Chrome Web Store, import from an
 * external Chromium browser profile, or load an unpacked folder on disk.
 */
export function ExtensionsDialog({ open, onOpenChange, onChanged }: ExtensionsDialogProps) {
  const installed = useBrowserExtensions();
  const [supported, setSupported] = useState(true);
  const [storeInput, setStoreInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [profiles, setProfiles] = useState<ExternalBrowserProfile[]>([]);
  const [profile, setProfile] = useState<ExternalBrowserProfile | null>(null);
  const [external, setExternal] = useState<ExternalExtension[] | null>(null);
  const asked = useRef(0);

  useEffect(() => {
    if (!open) {
      asked.current += 1;
      setProfile(null);
      setExternal(null);
      return;
    }
    let alive = true;
    void refreshBrowserExtensions();
    void browserExtensionsSupported().then((ok) => alive && setSupported(ok));
    void listExternalBrowserProfiles().then(
      (res) => alive && setProfiles(res.profiles.filter((p) => p.extensionCount > 0)),
      () => alive && setProfiles([])
    );
    return () => {
      alive = false;
    };
  }, [open]);

  const showProfile = (next: ExternalBrowserProfile) => {
    const ask = ++asked.current;
    if (next !== profile) setExternal(null);
    setProfile(next);
    const show = (list: ExternalExtension[]) => {
      if (asked.current === ask) setExternal(list);
    };
    void listExternalExtensions(next.browserId, next.dir).then(show, () => show([]));
  };

  const changed = () => {
    if (profile) showProfile(profile);
    onChanged?.();
  };

  const install = async (label: string, fn: () => Promise<ExtensionInstallResult>): Promise<boolean> => {
    setBusy(true);
    const pending = toast.loading(label);
    try {
      const res = await fn();
      toast.dismiss(pending);
      const added = reportExtensionInstall(res);
      await refreshBrowserExtensions();
      if (added) changed();
      return added;
    } catch (e) {
      toast.error(errorText(e, "Couldn't install extension"), { id: pending });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const installFromStore = async () => {
    const input = storeInput.trim();
    if (!input) return;
    if (await install("Downloading from the Chrome Web Store…", () => installExtensionFromStore(input))) setStoreInput("");
  };
  const loadUnpacked = async () => {
    const dir = await pickUnpackedExtensionFolder();
    if (dir) await install("Loading unpacked extension…", () => addUnpackedExtension(dir));
  };
  const addExternal = (ext: ExternalExtension) => {
    if (!profile) return;
    void install(`Importing ${ext.name} from ${profile.browserName}…`, () =>
      importExternalExtension(profile.browserId, profile.dir, ext.id)
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>Browser extensions</DialogTitle>
          <DialogDescription>
            {supported ? "Chrome extensions, in every browser tab." : "Extensions need macOS 15.4 or newer."}
          </DialogDescription>
        </DialogHeader>

        <div className="flex shrink-0 flex-col gap-2 border-b border-border/60 px-5 py-3">
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void installFromStore();
            }}
          >
            <Input
              value={storeInput}
              onChange={(e) => setStoreInput(e.target.value)}
              placeholder="Chrome Web Store link or extension ID"
              aria-label="Chrome Web Store link or extension ID"
              className="flex-1"
              disabled={busy}
            />
            <Button type="submit" disabled={busy || !storeInput.trim()}>
              {busy ? <Loader2 className="size-3.5 animate-spin" /> : null}
              Install
            </Button>
          </form>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void loadUnpacked()}>
              <FolderOpen />
              Load unpacked
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="outline" disabled={busy || profiles.length === 0}>
                  {profiles.length === 0 ? "No browser profiles with extensions" : "Import from browser"}
                  <ChevronDown />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-64">
                {profiles.map((p) => (
                  <DropdownMenuItem key={`${p.browserId}:${p.dir}`} onSelect={() => showProfile(p)}>
                    <div className="min-w-0 flex-1">
                      <div className="truncate">
                        {p.browserName} · {p.name}
                      </div>
                      {p.email ? <div className="truncate text-xs text-muted-foreground">{p.email}</div> : null}
                    </div>
                    <span className="shrink-0 text-meta tabular-nums text-muted-foreground">{p.extensionCount}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <DialogBody className="flex flex-col gap-4">
          {profile ? (
            <ExternalExtensions
              profile={profile}
              list={external}
              busy={busy}
              onAdd={addExternal}
              onClose={() => setProfile(null)}
            />
          ) : null}
          <section>
            <h3 className="mb-2 text-xs font-medium text-muted-foreground">Installed</h3>
            {installed.length === 0 ? (
              <EmptyState look="inline" icon={Puzzle} title="No extensions installed" />
            ) : (
              <ul className="flex flex-col gap-1.5">
                {installed.map((ext) => (
                  <ExtensionRow key={ext.key} ext={ext} onChanged={changed} />
                ))}
              </ul>
            )}
          </section>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
