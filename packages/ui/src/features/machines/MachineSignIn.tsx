import { useId, useState, type FormEvent } from "react";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { errorMessage } from "@/lib/errorMessage";
import type { Machine } from "@/lib/machineNames";
import { MachineAllow, MachinePublicKey } from "../../../wailsjs/go/main/App";

/**
 * For a machine that doesn't know this Mac yet: its password, once, or this
 * Mac's key to add there when it takes no password.
 */
export function MachineSignIn({ machine, autoFocus }: { machine: Machine; autoFocus?: boolean }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const id = useId();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setError("");
    try {
      await MachineAllow(machine.id, password);
    } catch (err) {
      setError(errorMessage(err, "Could not sign in"));
    } finally {
      setPassword("");
      setBusy(false);
    }
  };

  const copyKey = async () => {
    try {
      await navigator.clipboard.writeText(await MachinePublicKey(machine.id));
      toast.success("Key copied");
    } catch (err) {
      toast.error(errorMessage(err, "Could not copy the key"));
    }
  };

  if (machine.signIn === "key") {
    return (
      <div className="mt-3 flex items-center gap-3">
        <p className="min-w-0 flex-1 text-xs leading-relaxed text-muted-foreground">
          Add this Mac's key to ~/.ssh/authorized_keys there, or where your cloud provider keeps keys. Then try again.
        </p>
        <Button size="sm" variant="outline" onClick={() => void copyKey()}>
          <Copy className="size-3.5" />
          Copy key
        </Button>
      </div>
    );
  }
  return (
    <form className="mt-3 space-y-1.5" onSubmit={(e) => void submit(e)}>
      <label htmlFor={id} className="block truncate text-xs font-medium">
        Password for {machine.login || machine.address}
      </label>
      <div className="flex items-center gap-2">
        <Input
          id={id}
          type="password"
          autoFocus={autoFocus}
          autoComplete="off"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          disabled={busy}
          aria-invalid={!!error}
        />
        <Button size="sm" type="submit" disabled={busy || !password}>
          {busy ? "Connecting…" : "Connect"}
        </Button>
      </div>
      <p className={error ? "text-xs text-destructive" : "text-xs text-muted-foreground"} role={error ? "alert" : undefined}>
        {error || "The one you log in to that computer with. Used once to let this Mac in, and not saved."}
      </p>
    </form>
  );
}
