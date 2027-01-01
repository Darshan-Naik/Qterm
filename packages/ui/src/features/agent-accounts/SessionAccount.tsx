import type { RefObject } from "react";
import { toast } from "sonner";
import { OWN_ACCOUNT } from "@/lib/agentAccounts";
import { errorMessage } from "@/lib/errorMessage";
import { useSessionMachine } from "@/hooks/useSessionMachine";
import { useUI } from "@/store/ui";
import { SessionUseAccount } from "../../../wailsjs/go/main/App";
import { AccountPicker } from "./AccountPicker";

/** The account a session runs on, and moving it to another: the conversation goes along. */
export function SessionAccount({
  sessionId,
  adapterId,
  busy,
  disabled,
  backTo,
}: {
  sessionId: string;
  /** The agent it is on, or is about to go to. */
  adapterId: string;
  busy?: boolean;
  disabled?: boolean;
  backTo?: RefObject<{ focus: () => void } | null>;
}) {
  const machineId = useSessionMachine(sessionId);
  const onAgent = useUI((s) => {
    const session = s.sessions.find((x) => x.id === sessionId);
    return session?.adapterId || session?.agentCli || "";
  });
  const accountId = useUI((s) => s.sessions.find((x) => x.id === sessionId)?.accountId ?? OWN_ACCOUNT);
  // Another agent is only picked: it starts on the account that is in use.
  if (!adapterId || adapterId !== onAgent) return null;
  return (
    <AccountPicker
      adapterId={adapterId}
      machineId={machineId}
      value={accountId}
      disabled={disabled}
      backTo={backTo}
      blocked={busy ? "Stop the agent to switch accounts" : undefined}
      onPick={(id) =>
        void SessionUseAccount(sessionId, id, false).catch((e) => toast.error(errorMessage(e, "Couldn't switch accounts")))
      }
    />
  );
}
