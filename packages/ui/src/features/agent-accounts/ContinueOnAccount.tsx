import { useState } from "react";
import { Loader2, UserRound } from "lucide-react";
import { toast } from "sonner";
import { accountName, OWN_ACCOUNT, useAgentAccounts } from "@/lib/agentAccounts";
import { errorMessage } from "@/lib/errorMessage";
import { useSessionMachine } from "@/hooks/useSessionMachine";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import { SessionUseAccount } from "../../../wailsjs/go/main/App";
import { AccountMenu } from "./AccountMenu";

/**
 * Where a usage limit stopped the agent: picks the turn up again on another of
 * the user's accounts. Not drawn when there is none to go to.
 */
export function ContinueOnAccount({ sessionId, disabled, className }: { sessionId: string; disabled?: boolean; className?: string }) {
  const machineId = useSessionMachine(sessionId);
  const adapterId = useUI((s) => {
    const session = s.sessions.find((x) => x.id === sessionId);
    return session?.adapterId || session?.agentCli || "";
  });
  const current = useUI((s) => s.sessions.find((x) => x.id === sessionId)?.accountId ?? OWN_ACCOUNT);
  const accounts = useAgentAccounts(adapterId, machineId);
  const [moving, setMoving] = useState(false);
  const others = (accounts ?? []).filter((a) => a.id !== current && a.signedIn);
  if (others.length === 0) return null;
  const go = async (id: string) => {
    setMoving(true);
    try {
      await SessionUseAccount(sessionId, id, true);
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't switch accounts"));
    } finally {
      setMoving(false);
    }
  };
  const only = others.length === 1 ? others[0] : null;
  const button = (
    <button
      type="button"
      disabled={disabled || moving}
      onClick={only ? () => void go(only.id) : undefined}
      className={cn("inline-flex min-w-0 items-center gap-1.5 transition-colors focus-ring disabled:opacity-60", className)}
    >
      {moving ? <Loader2 className="size-3 shrink-0 animate-spin" /> : <UserRound className="size-3 shrink-0" />}
      <span className="truncate">{only ? `Continue on ${accountName(only)}` : "Continue on another account"}</span>
    </button>
  );
  if (only) return button;
  return (
    <AccountMenu accounts={others} onPick={(id) => void go(id)} machineId={machineId}>
      {button}
    </AccountMenu>
  );
}
