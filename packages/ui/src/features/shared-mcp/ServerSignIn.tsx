import { useState, type FormEvent } from "react";
import { Copy, ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { errorMessage } from "@/lib/errorMessage";
import { BrowserOpenURL } from "../../../wailsjs/runtime/runtime";
import { finishServerSignIn, type SharedServer } from "./sharedServers";
import type { ServerSignInRun } from "./useServerSignIn";

/**
 * A sign-in being waited for. The page comes back to the computer the server is
 * on by itself; from another machine it can't, so its address is pasted here.
 */
export function ServerSignIn({ machineId, server, run }: { machineId: string; server: SharedServer; run: ServerSignInRun }) {
  const [address, setAddress] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const finish = async (e: FormEvent) => {
    e.preventDefault();
    if (!address.trim() || sending) return;
    setSending(true);
    setError("");
    try {
      await finishServerSignIn(machineId, server.id, address.trim());
      setAddress("");
    } catch (err) {
      setError(errorMessage(err, "That address didn't work. Start the sign-in again."));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="mt-3 space-y-3 rounded-lg border border-border/60 bg-card/40 px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="flex min-w-48 flex-1 items-center gap-2 text-sm" role="status">
          <Loader2 className="size-3.5 shrink-0 animate-spin text-muted-foreground" />
          Sign in to {server.name} in your browser.
        </p>
        <Button size="sm" type="button" variant="ghost" onClick={run.cancel}>
          Cancel
        </Button>
        <Button
          size="sm"
          type="button"
          variant="ghost"
          onClick={() =>
            void navigator.clipboard.writeText(run.page).then(
              () => toast.success("Link copied"),
              () => toast.error("Couldn't copy the link")
            )
          }
        >
          <Copy />
          Copy link
        </Button>
        <Button size="sm" type="button" variant="secondary" onClick={() => BrowserOpenURL(run.page)}>
          <ExternalLink />
          Open page again
        </Button>
      </div>
      {machineId ? (
        <form className="space-y-1.5" onSubmit={(e) => void finish(e)}>
          <div className="flex gap-2">
            <Input
              controlSize="sm"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="http://127.0.0.1:…"
              aria-label="Address the browser ended on"
              aria-invalid={!!error}
              autoComplete="off"
              spellCheck={false}
              className="flex-1 font-mono"
            />
            <Button size="sm" type="submit" variant="secondary" disabled={!address.trim() || sending}>
              {sending ? "Finishing…" : "Finish"}
            </Button>
          </div>
          <p className={error ? "text-xs text-destructive" : "text-xs text-muted-foreground"} role={error ? "alert" : undefined}>
            {error || "After you sign in, the browser ends on a page that doesn't load. Copy its address and paste it here."}
          </p>
        </form>
      ) : null}
    </div>
  );
}
