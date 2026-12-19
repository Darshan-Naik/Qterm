import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { importExternalPasswords, importSummary } from "@/features/browser-passwords";
import { errorText } from "./address";
import {
  importExternalCookies,
  importExternalHistory,
  listExternalBrowserProfiles,
  openFullDiskAccessSettings,
  type ExternalBrowserProfile,
  type ExternalBrowserProfiles,
} from "./browserExtrasApi";

type ImportBrowserDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called after importing cookies so the active tab can reload signed in. */
  onCookiesImported?: () => void;
};

/**
 * Imports sign-in cookies and browsing history from installed macOS Chromium
 * browsers (Chrome, Arc, Brave, Edge, Chromium) without modifying them.
 */
export function ImportBrowserDialog({
  open,
  onOpenChange,
  onCookiesImported,
}: ImportBrowserDialogProps) {
  const [data, setData] = useState<ExternalBrowserProfiles | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setData(null);
    let cancelled = false;
    void listExternalBrowserProfiles()
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch(() => {
        if (!cancelled) setData({ profiles: [], blocked: false });
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const handleImportCookies = async (profile: ExternalBrowserProfile) => {
    const key = `${profile.browserId}:${profile.dir}:cookies`;
    setBusyKey(key);
    const pending = toast.loading(`Importing sign-ins from ${profile.browserName} (${profile.name})…`);
    try {
      const res = await importExternalCookies(profile.browserId, profile.dir);
      toast.dismiss(pending);
      if (!res.ok) {
        toast.error(res.error || "Couldn't import sign-ins");
        return;
      }
      const imported = res.imported ?? 0;
      const details: string[] = [];
      if (res.googleSkipped) details.push("Google accounts need direct sign-in here");
      toast.success(
        `Imported ${imported} cookie${imported === 1 ? "" : "s"} from ${profile.browserName}`,
        details.length ? { description: details.join(". ") } : undefined
      );
      onCookiesImported?.();
      onOpenChange(false);
    } catch (e) {
      toast.dismiss(pending);
      toast.error(errorText(e, "Couldn't import sign-ins"));
    } finally {
      setBusyKey(null);
    }
  };

  const handleImportHistory = async (profile: ExternalBrowserProfile) => {
    const key = `${profile.browserId}:${profile.dir}:history`;
    setBusyKey(key);
    const pending = toast.loading(`Importing history from ${profile.browserName} (${profile.name})…`);
    try {
      const res = await importExternalHistory(profile.browserId, profile.dir);
      toast.dismiss(pending);
      if (!res.ok) {
        toast.error(res.error || "Couldn't import history");
        return;
      }
      const imported = res.imported ?? 0;
      toast.success(
        `Imported ${imported} visited page${imported === 1 ? "" : "s"} from ${profile.browserName}`
      );
      onOpenChange(false);
    } catch (e) {
      toast.dismiss(pending);
      toast.error(errorText(e, "Couldn't import history"));
    } finally {
      setBusyKey(null);
    }
  };

  const handleImportPasswords = async (profile: ExternalBrowserProfile) => {
    setBusyKey(`${profile.browserId}:${profile.dir}:passwords`);
    const pending = toast.loading(`Importing passwords from ${profile.browserName} (${profile.name})…`);
    try {
      const res = await importExternalPasswords(profile.browserId, profile.dir);
      toast.dismiss(pending);
      if (!res.ok) {
        toast.error(res.error || "Couldn't import passwords");
        return;
      }
      toast.success(importSummary(res, profile.browserName));
      onOpenChange(false);
    } catch (e) {
      toast.dismiss(pending);
      toast.error(errorText(e, "Couldn't import passwords"));
    } finally {
      setBusyKey(null);
    }
  };

  const profiles = data?.profiles ?? [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="p-0" size="md">
        <div className="border-b border-border/60 px-5 py-4">
          <DialogHeader>
            <DialogTitle>Import from browser</DialogTitle>
            <DialogDescription>
              Copy sign-ins, passwords or history from Chrome, Arc, Brave, or Edge. Your external
              browser isn’t modified.
            </DialogDescription>
          </DialogHeader>
        </div>

        <div className="max-h-[60vh] overflow-y-auto px-5 py-4 text-[13px]">
          {data === null ? (
            <div className="flex items-center gap-2 py-2 text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" />
              <span>Looking for browser profiles…</span>
            </div>
          ) : profiles.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {profiles.map((profile) => {
                const cookieKey = `${profile.browserId}:${profile.dir}:cookies`;
                const historyKey = `${profile.browserId}:${profile.dir}:history`;
                const passwordsKey = `${profile.browserId}:${profile.dir}:passwords`;
                const anyBusy = busyKey !== null;
                return (
                  <li
                    key={`${profile.browserId}:${profile.dir}`}
                    className="flex items-center gap-3 rounded-md border border-border/50 bg-background/40 px-3 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-medium">{profile.name}</span>
                        <span className="shrink-0 rounded bg-muted px-1.5 py-px text-[10.5px] text-muted-foreground">
                          {profile.browserName}
                        </span>
                      </div>
                      {profile.email ? (
                        <div className="truncate text-[11.5px] text-muted-foreground">
                          {profile.email}
                        </div>
                      ) : null}
                    </div>

                    {profile.hasCookies ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2.5 text-[11.5px]"
                        disabled={anyBusy}
                        onClick={() => void handleImportCookies(profile)}
                      >
                        {busyKey === cookieKey ? (
                          <Loader2 className="size-3 animate-spin" />
                        ) : null}
                        Sign-ins
                      </Button>
                    ) : null}

                    {profile.hasHistory ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2.5 text-[11.5px]"
                        disabled={anyBusy}
                        onClick={() => void handleImportHistory(profile)}
                      >
                        {busyKey === historyKey ? (
                          <Loader2 className="size-3 animate-spin" />
                        ) : null}
                        History
                      </Button>
                    ) : null}

                    {profile.hasPasswords ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2.5 text-[11.5px]"
                        disabled={anyBusy}
                        onClick={() => void handleImportPasswords(profile)}
                      >
                        {busyKey === passwordsKey ? (
                          <Loader2 className="size-3 animate-spin" />
                        ) : null}
                        Passwords
                      </Button>
                    ) : null}
                  </li>
                );
              })}
              <li className="pt-1 text-[11.5px] text-muted-foreground">
                macOS may ask to read your browser’s Keychain key for sign-ins and passwords. Choose Allow.
                Google logins aren’t carried over — sign in to Google directly here.
              </li>
            </ul>
          ) : data.blocked ? (
            <div className="flex flex-col items-start gap-3">
              <p className="text-[12.5px] text-muted-foreground">
                macOS is blocking access to your external browser’s data. Enable Full Disk Access
                for Qterm, then quit and reopen the app.
              </p>
              <Button
                size="sm"
                onClick={() => void openFullDiskAccessSettings().catch(() => {})}
              >
                Open Full Disk Access settings
              </Button>
            </div>
          ) : (
            <p className="text-[12.5px] text-muted-foreground">
              No Chrome, Arc, Brave, or Edge profiles were found on this Mac.
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
