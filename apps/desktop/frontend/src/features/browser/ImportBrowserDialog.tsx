import { useEffect, useState } from "react";
import { Globe, Loader2, ShieldOff } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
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
import { ImportProfileRow, type ImportKind } from "./ImportProfileRow";

type ImportBrowserDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called after importing cookies so the active tab can reload signed in. */
  onCookiesImported?: () => void;
};

const WHAT: Record<ImportKind, string> = { cookies: "sign-ins", history: "history", passwords: "passwords" };

const counted = (n: number, thing: string) => `${n} ${thing}${n === 1 ? "" : "s"}`;

/** Copies one kind of thing and says what came over: a title, and a note when there is one. */
async function copyFrom(profile: ExternalBrowserProfile, kind: ImportKind): Promise<[string, string?]> {
  const { browserId, dir, browserName } = profile;
  const failed = `Couldn't import ${WHAT[kind]}`;
  if (kind === "passwords") {
    const res = await importExternalPasswords(browserId, dir);
    if (!res.ok) throw new Error(res.error || failed);
    return [importSummary(res, browserName)];
  }
  if (kind === "history") {
    const res = await importExternalHistory(browserId, dir);
    if (!res.ok) throw new Error(res.error || failed);
    return [`Imported ${counted(res.imported ?? 0, "visited page")} from ${browserName}`];
  }
  const res = await importExternalCookies(browserId, dir);
  if (!res.ok) throw new Error(res.error || failed);
  const notes = [
    res.googleSkipped ? "Google logins aren't imported. Sign in to Google here." : "",
    res.undecryptable ? `${res.undecryptable} could not be read.` : "",
  ].filter(Boolean);
  return [`Imported ${counted(res.imported ?? 0, "cookie")} from ${browserName}`, notes.join(" ") || undefined];
}

/**
 * Copies sign-ins, history and passwords from the Chromium browsers on this Mac
 * (Chrome, Arc, Brave, Edge, Chromium) without changing them.
 */
export function ImportBrowserDialog({ open, onOpenChange, onCookiesImported }: ImportBrowserDialogProps) {
  const [data, setData] = useState<ExternalBrowserProfiles | null>(null);
  const [busy, setBusy] = useState<{ profile: ExternalBrowserProfile; kind: ImportKind } | null>(null);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    void listExternalBrowserProfiles().then(
      (res) => alive && setData(res),
      () => alive && setData({ profiles: [], blocked: false })
    );
    return () => {
      alive = false;
    };
  }, [open]);

  const run = async (profile: ExternalBrowserProfile, kind: ImportKind) => {
    setBusy({ profile, kind });
    const pending = toast.loading(`Importing ${WHAT[kind]} from ${profile.browserName} (${profile.name})…`);
    try {
      const [title, description] = await copyFrom(profile, kind);
      toast.success(title, { id: pending, description });
      if (kind === "cookies") onCookiesImported?.();
      onOpenChange(false);
    } catch (e) {
      toast.error(errorText(e, `Couldn't import ${WHAT[kind]}`), { id: pending });
    } finally {
      setBusy(null);
    }
  };

  const profiles = data?.profiles ?? [];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>Import from browser</DialogTitle>
          <DialogDescription>Copy sign-ins, history or passwords from another browser on this Mac.</DialogDescription>
        </DialogHeader>
        <DialogBody>
          {data === null ? (
            <div className="flex items-center gap-2 py-2 text-xs text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" />
              Looking for browser profiles…
            </div>
          ) : profiles.length > 0 ? (
            <div className="flex flex-col gap-3">
              <ul className="flex flex-col gap-2">
                {profiles.map((profile) => (
                  <ImportProfileRow
                    key={`${profile.browserId}:${profile.dir}`}
                    profile={profile}
                    busy={busy?.profile === profile ? busy.kind : null}
                    disabled={busy !== null}
                    onImport={(kind) => void run(profile, kind)}
                  />
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">
                If macOS asks for your keychain, choose Allow. Google logins aren't copied.
              </p>
            </div>
          ) : data.blocked ? (
            <EmptyState
              look="compact"
              icon={ShieldOff}
              title="macOS is blocking access"
              description="Allow Qterm under Full Disk Access, then reopen it."
              actions={[
                {
                  id: "settings",
                  label: "Open Full Disk Access",
                  primary: true,
                  onClick: () => void openFullDiskAccessSettings().catch(() => {}),
                },
              ]}
            />
          ) : (
            <EmptyState
              look="compact"
              icon={Globe}
              title="No browser profiles found"
              description="Looked for Chrome, Arc, Brave and Edge."
            />
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
