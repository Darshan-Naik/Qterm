import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, Copy, ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { accountAbout, accountName, useAgentAccounts } from "@/lib/agentAccounts";
import { errorMessage } from "@/lib/errorMessage";
import { deviceCode, signInLink, wantsCode } from "@/lib/terminalText";
import { WriteSession } from "../../../wailsjs/go/main/App";
import { BrowserOpenURL } from "../../../wailsjs/runtime/runtime";
import { useSignInOutput } from "./useSignInOutput";

type AccountSignInStepProps = {
  adapterId: string;
  agentName: string;
  machineId: string;
  accountId: string;
  sessionId: string;
  onSignedIn: () => void;
};

/** A sign-in under way: what the agent's own command says, with its link and its code to hand. */
export function AccountSignInStep({ adapterId, agentName, machineId, accountId, sessionId, onSignedIn }: AccountSignInStepProps) {
  const { output, closed } = useSignInOutput(sessionId);
  const account = useAgentAccounts(adapterId, machineId)?.find((a) => a.id === accountId);
  const signedIn = !!account?.signedIn;
  const [code, setCode] = useState("");
  const link = signInLink(output);
  const typed = deviceCode(output);

  useEffect(() => {
    if (signedIn) onSignedIn();
  }, [signedIn, onSignedIn]);

  if (account && signedIn) {
    return (
      <div className="flex items-start gap-3 rounded-lg border border-border/60 bg-card/40 px-4 py-3" role="status">
        <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-status-success" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{accountName(account)}</div>
          <div className="truncate text-xs text-muted-foreground">{accountAbout(account)}</div>
        </div>
      </div>
    );
  }

  const send = (e: FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    void WriteSession(sessionId, `${code.trim()}\r`).then(
      () => setCode(""),
      (err) => toast.error(errorMessage(err, "Couldn't send the code"))
    );
  };
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-sm" role="status">
        {closed ? null : <Loader2 className="size-3.5 shrink-0 animate-spin text-muted-foreground" />}
        <span>{closed ? "The sign-in was closed before it finished." : `Sign in to ${agentName} in your browser.`}</span>
      </div>
      {closed ? null : (
        <p className="text-xs leading-relaxed text-muted-foreground">
          If the page opens signed in as someone else, sign out there first, or open the link in a private window.
        </p>
      )}
      {typed ? (
        <div className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Code to enter there</span>
          <code className="select-text rounded-md bg-muted px-2 py-1 font-mono text-sm">{typed}</code>
        </div>
      ) : null}
      {link && !closed ? (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => BrowserOpenURL(link)}>
            <ExternalLink className="size-3.5" />
            Open sign-in page
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              void navigator.clipboard.writeText(link).then(
                () => toast.success("Link copied"),
                () => toast.error("Couldn't copy the link")
              )
            }
          >
            <Copy className="size-3.5" />
            Copy link
          </Button>
        </div>
      ) : null}
      {wantsCode(output) && !closed ? (
        <form className="flex gap-2" onSubmit={send}>
          <Input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Paste the code, if the page gives one"
            aria-label="Code from the sign-in page"
            autoComplete="off"
            spellCheck={false}
            className="h-7 flex-1"
          />
          <Button size="sm" type="submit" variant="secondary" disabled={!code.trim()}>
            Send
          </Button>
        </form>
      ) : null}
    </div>
  );
}
