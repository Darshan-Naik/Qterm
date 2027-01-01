import { useCallback, useId, useMemo, useState, type FormEvent } from "react";
import { ArrowLeft, ChevronRight } from "lucide-react";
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
import { Switch } from "@/components/ui/switch";
import { matchProviders } from "@/components/agent/matchProviders";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import { useAgentAccounts } from "@/lib/agentAccounts";
import { errorMessage } from "@/lib/errorMessage";
import { focusSession } from "@/lib/sessions";
import type { AgentCLI } from "@/lib/providers";
import { uiStore } from "@/store/ui";
import { AccountSignInStep } from "./AccountSignInStep";
import { addAccount, chooseAccount, type AccountSignIn } from "./manageAccounts";

type AddProviderDialogProps = {
  clis: readonly AgentCLI[];
  machineId: string;
  /** Opens on this agent's own step: one more account of it. */
  startWith?: AgentCLI;
  isHere: (cli: AgentCLI) => boolean;
  onInstall: (cli: AgentCLI) => void;
  onClose: () => void;
};

const KNOWN = (c: AgentCLI) => (c.essential ? 0 : c.featured ? 1 : 2);

/** What picking an agent does: one more account of it, its install, or nothing. */
function offer(cli: AgentCLI, here: boolean): { note: string; can: boolean } {
  if (here) return cli.features?.accounts ? { note: "Add an account", can: true } : { note: "Added, one account", can: false };
  return cli.installCommand ? { note: "Install", can: true } : { note: "Not installed", can: false };
}

/** Adds an agent, or one more account of an agent that is there already. */
export function AddProviderDialog({ clis, machineId, startWith, isHere, onInstall, onClose }: AddProviderDialogProps) {
  const [cli, setCli] = useState<AgentCLI | null>(startWith ?? null);
  const [query, setQuery] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [signIn, setSignIn] = useState<AccountSignIn | null>(null);
  const [done, setDone] = useState(false);
  const nameId = useId();
  const account = useAgentAccounts(cli?.id ?? "", machineId)?.find((a) => a.id === signIn?.accountId);
  const signedIn = useCallback(() => setDone(true), []);

  const list = useMemo(
    () =>
      matchProviders(clis.filter((c) => c.id !== "plain"), query).sort(
        (a, b) =>
          Number(!(isHere(a) && a.features?.accounts)) - Number(!(isHere(b) && b.features?.accounts)) ||
          Number(offer(b, isHere(b)).can) - Number(offer(a, isHere(a)).can) ||
          KNOWN(a) - KNOWN(b)
      ),
    [clis, query, isHere]
  );

  const pick = (next: AgentCLI) => {
    if (isHere(next)) setCli(next);
    else {
      onInstall(next);
      onClose();
    }
  };
  const start = async (e: FormEvent) => {
    e.preventDefault();
    if (!cli || busy) return;
    setBusy(true);
    setError("");
    try {
      setSignIn(await addAccount(cli.id, name.trim(), machineId));
    } catch (err) {
      setError(errorMessage(err, "Couldn't add the account"));
    } finally {
      setBusy(false);
    }
  };
  const showTerminal = () => {
    if (!signIn) return;
    onClose();
    uiStore.set({ appMode: "workspace" });
    void focusSession(signIn.sessionId);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>{cli ? `Add ${cli.name} account` : "Add provider"}</DialogTitle>
          <DialogDescription>
            {cli
              ? "Each account keeps its own login and limits. Your settings, skills and conversations are shared, so a session can move between them."
              : "Install an agent, or sign in to one you have with another account."}
          </DialogDescription>
        </DialogHeader>
        {!cli ? (
          <DialogBody className="space-y-3">
            <Input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search providers"
              aria-label="Search providers"
            />
            <ul className="-mx-1 max-h-80 overflow-y-auto">
              {list.map((c) => {
                const { note, can } = offer(c, isHere(c));
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      disabled={!can}
                      onClick={() => pick(c)}
                      className="flex h-10 w-full cursor-pointer items-center gap-3 rounded-md px-2 text-left text-sm transition-colors enabled:hover:bg-hover focus-ring-inset disabled:cursor-default"
                    >
                      <AgentIcon agent={c.id} className={can ? "size-4" : "size-4 opacity-50"} />
                      <span className={can ? "min-w-0 flex-1 truncate" : "min-w-0 flex-1 truncate text-muted-foreground"}>{c.name}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">{note}</span>
                      <ChevronRight className={can ? "size-3.5 shrink-0 text-muted-foreground" : "invisible size-3.5 shrink-0"} />
                    </button>
                  </li>
                );
              })}
              {list.length === 0 ? <li className="px-2 py-4 text-center text-xs text-muted-foreground">No matching providers.</li> : null}
            </ul>
          </DialogBody>
        ) : signIn ? (
          <>
            <DialogBody className="space-y-3">
              <AccountSignInStep
                adapterId={cli.id}
                agentName={cli.name}
                machineId={machineId}
                accountId={signIn.accountId}
                sessionId={signIn.sessionId}
                onSignedIn={signedIn}
              />
              {done && account ? (
                <label className="flex items-center justify-between gap-4 text-sm">
                  <span>
                    Use for new sessions
                    <span className="block text-xs text-muted-foreground">Open sessions stay on the account they have.</span>
                  </span>
                  <Switch checked={account.active} disabled={account.active} onCheckedChange={() => void chooseAccount(account, machineId)} />
                </label>
              ) : null}
            </DialogBody>
            <DialogFooter>
              {done ? (
                <Button size="sm" onClick={onClose}>
                  Done
                </Button>
              ) : (
                <>
                  <Button size="sm" variant="ghost" onClick={onClose}>
                    Finish later
                  </Button>
                  <Button size="sm" variant="secondary" onClick={showTerminal}>
                    Show terminal
                  </Button>
                </>
              )}
            </DialogFooter>
          </>
        ) : (
          <form className="contents" onSubmit={(e) => void start(e)}>
            <DialogBody className="space-y-1.5">
              <label htmlFor={nameId} className="text-sm font-medium">
                Name <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <Input id={nameId} autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Work" />
              <p className={error ? "text-xs text-destructive" : "text-xs text-muted-foreground"} role={error ? "alert" : undefined}>
                {error || "Without one it goes by the email it is signed in with."}
              </p>
            </DialogBody>
            <DialogFooter>
              {startWith ? (
                <Button size="sm" type="button" variant="ghost" onClick={onClose}>
                  Cancel
                </Button>
              ) : (
                <Button size="sm" type="button" variant="ghost" onClick={() => setCli(null)}>
                  <ArrowLeft className="size-3.5" />
                  Back
                </Button>
              )}
              <Button size="sm" type="submit" disabled={busy}>
                {busy ? "Starting…" : "Sign in"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
