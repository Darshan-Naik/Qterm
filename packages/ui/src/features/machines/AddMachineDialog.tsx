import { useEffect, useId, useState, type FormEvent } from "react";
import { Server } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { errorMessage } from "@/lib/errorMessage";
import { useMachine } from "@/lib/machines";
import { machineStatusLine } from "@/lib/machineNames";
import { MachineAdd, MachineConnect, MachineRemove, MachineSSHHosts } from "../../../wailsjs/go/main/App";
import { openMachineFolder } from "./machineDialogs";
import { MachineDot } from "./MachineDot";
import { MachineSignIn } from "./MachineSignIn";

/** Adds a computer by its SSH address, and stays until it is connected or can't be. */
export function AddMachineDialog({ onClose }: { onClose: () => void }) {
  const [address, setAddress] = useState("");
  const [name, setName] = useState("");
  const [known, setKnown] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [machineId, setMachineId] = useState("");
  const machine = useMachine(machineId || undefined);
  const addressId = useId();
  const nameId = useId();

  useEffect(() => {
    void MachineSSHHosts()
      .then((list) => setKnown(list ?? []))
      .catch(() => undefined);
  }, []);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!address.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      setMachineId(await MachineAdd(name.trim(), address.trim()));
    } catch (err) {
      setError(errorMessage(err, "Could not add the machine"));
    } finally {
      setBusy(false);
    }
  };

  // One that never connected isn't worth keeping while its address is put right.
  const change = async () => {
    await MachineRemove(machineId, false).catch(() => undefined);
    setMachineId("");
  };

  const failed = machine?.status === "unreachable" || machine?.status === "refused";

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>Add machine</DialogTitle>
          <DialogDescription>
            Run sessions on another computer of yours, over your own SSH. If it has Qterm, you see what is open there. If
            not, a small program is put in its home folder.
          </DialogDescription>
        </DialogHeader>
        {machineId ? (
          <>
            <DialogBody>
              <div className="flex items-start gap-3 rounded-lg border border-border/60 bg-card/40 px-4 py-3" aria-live="polite">
                <MachineDot status={machine?.status ?? "connecting"} className="mt-1.5" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{machine?.name ?? address}</div>
                  <div className="mt-0.5 select-text text-xs leading-relaxed text-muted-foreground">
                    {machine ? machineStatusLine(machine) : "Connecting…"}
                  </div>
                  {machine?.signIn ? <MachineSignIn machine={machine} autoFocus /> : null}
                </div>
              </div>
            </DialogBody>
            <DialogFooter>
              {failed ? (
                <>
                  <Button size="sm" variant="ghost" onClick={() => void change()}>
                    Change address
                  </Button>
                  {/* With a password to give, that is what there is to try. */}
                  {machine?.signIn === "password" ? null : (
                    <Button size="sm" onClick={() => void MachineConnect(machineId)}>
                      Try again
                    </Button>
                  )}
                </>
              ) : (
                <>
                  <Button size="sm" variant="ghost" onClick={onClose}>
                    Close
                  </Button>
                  <Button size="sm" disabled={machine?.status !== "connected"} onClick={() => openMachineFolder(machineId)}>
                    Add project
                  </Button>
                </>
              )}
            </DialogFooter>
          </>
        ) : (
          <form className="contents" onSubmit={(e) => void add(e)}>
            <DialogBody className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor={addressId} className="text-sm font-medium">
                  Address
                </label>
                <Input
                  id={addressId}
                  autoFocus
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="me@devbox.local"
                  spellCheck={false}
                  autoCapitalize="off"
                  autoCorrect="off"
                  aria-invalid={!!error}
                />
                <p className={error ? "text-xs text-destructive" : "text-xs text-muted-foreground"} role={error ? "alert" : undefined}>
                  {error || "A host from your SSH config, or user@host. Add :port if it isn't 22."}
                </p>
              </div>
              {known.length > 0 ? (
                <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto" aria-label="From your SSH config">
                  {known.map((host) => (
                    <Button key={host} size="sm" type="button" variant="outline" onClick={() => setAddress(host)}>
                      <Server className="size-3.5" />
                      {host}
                    </Button>
                  ))}
                </div>
              ) : null}
              <div className="space-y-1.5">
                <label htmlFor={nameId} className="text-sm font-medium">
                  Name <span className="font-normal text-muted-foreground">(optional)</span>
                </label>
                <Input id={nameId} value={name} onChange={(e) => setName(e.target.value)} placeholder="Dev box" />
              </div>
            </DialogBody>
            <DialogFooter>
              <Button size="sm" type="button" variant="ghost" onClick={onClose}>
                Cancel
              </Button>
              <Button size="sm" type="submit" disabled={busy || !address.trim()}>
                Add machine
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
