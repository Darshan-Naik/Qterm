import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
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
import { machineStatusLine, machineSystem } from "@/lib/machineNames";
import { MachineAdd, MachineConnect, MachineRemove, MachineSSHHosts, MachineTailnet } from "../../../wailsjs/go/main/App";
import { openMachineFolder } from "./machineDialogs";
import { MachineDot } from "./MachineDot";
import { MachineSignIn } from "./MachineSignIn";
import { MachineSuggestions } from "./MachineSuggestions";
import { suggestedName } from "./suggestedName";

type Computers = NonNullable<Awaited<ReturnType<typeof MachineTailnet>>>;

/** Adds a computer by its SSH address, and stays until it is connected or can't be. */
export function AddMachineDialog({ onClose }: { onClose: () => void }) {
  const [address, setAddress] = useState("");
  const [name, setName] = useState("");
  const [known, setKnown] = useState<string[]>([]);
  const [found, setFound] = useState<Computers>([]);
  const [computers, setComputers] = useState<Computers>([]);
  const [onFooter, setOnFooter] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [machineId, setMachineId] = useState("");
  const machine = useMachine(machineId || undefined);
  const addressId = useId();
  const nameId = useId();
  const addressRef = useRef<HTMLInputElement>(null);
  const filledName = useRef("");

  useEffect(() => {
    const hosts = MachineSSHHosts()
      .then((list) => setKnown(list ?? []))
      .catch(() => undefined);
    // Last to show, as the last in the dialog: nothing moves but the footer.
    void Promise.all([MachineTailnet(), hosts])
      .then(([list]) => setFound(list ?? []))
      .catch(() => undefined);
  }, []);

  // And that one not from under the pointer.
  useEffect(() => {
    if (!onFooter) setComputers(found);
  }, [found, onFooter]);

  const pick = (host: string, own = "") => {
    setAddress(host);
    setError("");
    setName(suggestedName(name, filledName.current, own));
    filledName.current = own;
  };

  const pickComputer = (computer: Computers[number]) => {
    flushSync(() => pick(computer.address, computer.name));
    // At the start, where a user name goes.
    addressRef.current?.focus();
    addressRef.current?.setSelectionRange(0, 0);
  };
  const picked = computers.some((c) => c.address === address);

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
      {/* By its top, which stays where it is as the suggestions come in, and as far down as they need. */}
      <DialogContent
        size="md"
        position="top"
        guarded
        style={{ maxHeight: "calc(100vh - max(5.5rem, 20vh) - 1rem)" }}
      >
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
                  ref={addressRef}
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
                  {error ||
                    (picked
                      ? "Add user@ in front if your user name there is different."
                      : "A host from your SSH config, or user@host. Add :port if it isn't 22.")}
                </p>
              </div>
              <div className="space-y-1.5">
                <label htmlFor={nameId} className="text-sm font-medium">
                  Name <span className="font-normal text-muted-foreground">(optional)</span>
                </label>
                <Input id={nameId} value={name} onChange={(e) => setName(e.target.value)} placeholder="Dev box" />
              </div>
              {known.length > 0 ? (
                <MachineSuggestions from="From your SSH config">
                  {known.map((host) => (
                    <Button key={host} size="sm" type="button" variant="outline" onClick={() => pick(host)}>
                      <Server className="size-3.5" />
                      {host}
                    </Button>
                  ))}
                </MachineSuggestions>
              ) : null}
              {computers.length > 0 ? (
                <MachineSuggestions from="From Tailscale">
                  {computers.map((c) => (
                    <Button
                      key={c.address}
                      size="sm"
                      type="button"
                      variant="outline"
                      className="max-w-full"
                      title={c.address}
                      onClick={() => pickComputer(c)}
                    >
                      <Server className={c.online ? "size-3.5" : "size-3.5 text-muted-foreground"} />
                      <span className={c.online ? "truncate" : "truncate text-muted-foreground"}>{c.name}</span>
                      <span className="font-normal text-muted-foreground">
                        {machineSystem(c)}
                        {c.online ? "" : ", offline"}
                      </span>
                    </Button>
                  ))}
                </MachineSuggestions>
              ) : null}
            </DialogBody>
            <DialogFooter onPointerEnter={() => setOnFooter(true)} onPointerLeave={() => setOnFooter(false)}>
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
