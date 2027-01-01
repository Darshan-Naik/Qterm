import { memo, type RefObject } from "react";
import { UserRound } from "lucide-react";
import { accountName, useAgentAccounts } from "@/lib/agentAccounts";
import { AccountMenu } from "./AccountMenu";

type AccountPickerProps = {
  adapterId: string;
  machineId?: string;
  /** The account it is on; unset is the one new sessions get. */
  value?: string;
  onPick: (accountId: string) => void;
  blocked?: string;
  disabled?: boolean;
  /** The box being typed in, which the keyboard goes back to. */
  backTo?: RefObject<{ focus: () => void } | null>;
};

/** Which of the agent's accounts to work on, beside the model. Not drawn while there is only one. */
export const AccountPicker = memo(function AccountPicker({
  adapterId,
  machineId = "",
  value,
  onPick,
  blocked,
  disabled,
  backTo,
}: AccountPickerProps) {
  const accounts = useAgentAccounts(adapterId, machineId);
  if (!accounts || accounts.length < 2) return null;
  const picked = accounts.find((a) => a.id === value) ?? accounts.find((a) => a.active) ?? accounts[0];
  const name = accountName(picked);
  return (
    <AccountMenu accounts={accounts} value={picked.id} onPick={onPick} machineId={machineId} blocked={blocked} backTo={backTo}>
      <button
        type="button"
        disabled={disabled}
        aria-label={`Account: ${name}`}
        title={`Account: ${name}`}
        className="inline-flex h-7 min-w-0 shrink cursor-pointer items-center gap-1.5 rounded-md px-1.5 text-sm text-muted-foreground transition-colors hover:bg-hover hover:text-foreground focus-ring disabled:pointer-events-none disabled:opacity-50 data-[state=open]:bg-accent data-[state=open]:text-foreground"
      >
        <UserRound className="size-3.5 shrink-0" />
        <span className="max-w-28 truncate @max-[30rem]:hidden">{picked.name || picked.email || name}</span>
      </button>
    </AccountMenu>
  );
});
