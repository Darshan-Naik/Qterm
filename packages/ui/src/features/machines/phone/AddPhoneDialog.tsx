import { useCallback, useEffect, useState } from "react";
import { Copy, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import type { Device, Invite } from "@bindings/qterm/internal/phonedoor/models.js";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { errorMessage } from "@/lib/errorMessage";
import { InvitePhone } from "../../../../wailsjs/go/main/App";
import { QrCode } from "./QrCode";

/** Lets one device in: a code to scan, good once and for a short while. Stays until it is in. */
export function AddPhoneDialog({ devices, onClose }: { devices: readonly Device[]; onClose: () => void }) {
  const [openedAt] = useState(() => Date.now());
  const [invite, setInvite] = useState<Invite | null>(null);
  const [old, setOld] = useState(false);
  const [error, setError] = useState("");
  const joined = devices.find((d) => d.addedAt >= openedAt);

  const ask = useCallback(async () => {
    setError("");
    try {
      setInvite(await InvitePhone());
      setOld(false);
    } catch (e) {
      setError(errorMessage(e, "Could not make a code"));
    }
  }, []);
  useEffect(() => void ask(), [ask]);
  useEffect(() => {
    if (!invite) return;
    const timer = window.setTimeout(() => setOld(true), Math.max(0, invite.until - Date.now()));
    return () => window.clearTimeout(timer);
  }, [invite]);

  const copy = () =>
    void navigator.clipboard.writeText(invite?.address ?? "").then(
      () => toast.success("Address copied. It works once."),
      () => toast.error("Couldn't copy the address"),
    );

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Add a device</DialogTitle>
          <DialogDescription>
            Scan this with your phone's camera. Tailscale has to be on there, signed in to the same account as on this Mac.
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <div className="flex min-h-64 flex-col items-center justify-center gap-3" aria-live="polite">
            {joined ? (
              <p className="text-sm font-medium">{joined.name} is in.</p>
            ) : error ? (
              <p className="text-xs text-destructive" role="alert">
                {error}
              </p>
            ) : old ? (
              <>
                <p className="text-xs text-muted-foreground">This code is out of date.</p>
                <Button size="sm" variant="outline" onClick={() => void ask()}>
                  <RefreshCw className="size-3.5" />
                  New code
                </Button>
              </>
            ) : invite ? (
              <>
                <QrCode rows={invite.code ?? []} label="A code to scan with your phone" />
                <p className="text-center text-xs leading-relaxed text-muted-foreground">
                  It lets in one device and lasts two minutes. The very first time, the page can take half a minute to open.
                </p>
              </>
            ) : null}
          </div>
        </DialogBody>
        <DialogFooter>
          {joined ? (
            <Button size="sm" onClick={onClose}>
              Done
            </Button>
          ) : (
            <>
              <Button size="sm" variant="ghost" onClick={onClose}>
                Cancel
              </Button>
              <Button size="sm" variant="outline" disabled={!invite || old || !!error} onClick={copy}>
                <Copy className="size-3.5" />
                Copy address
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
