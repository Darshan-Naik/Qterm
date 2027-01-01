import { useMemo } from "react";
import { limitsOfAccount, useLiveUsage } from "@/features/usage/liveUsage";
import { repeatedAccounts, type AgentAccount } from "@/lib/agentAccounts";
import { cn } from "@/lib/utils";
import { AccountRow } from "./AccountRow";

/** An agent's accounts in Settings. Nothing while it has only its own login. */
export function AccountRows({
  accounts,
  machineId,
  className,
}: {
  accounts: readonly AgentAccount[] | undefined;
  machineId: string;
  className?: string;
}) {
  const usage = useLiveUsage();
  const repeated = useMemo(() => repeatedAccounts(accounts ?? []), [accounts]);
  if (!accounts || accounts.length < 2) return null;
  return (
    <ul className={cn("mt-2.5 divide-y divide-border/40 rounded-md border border-border/60", className)} aria-label="Accounts">
      {accounts.map((account) => (
        <AccountRow
          key={account.id}
          account={account}
          machineId={machineId}
          // What is read here is of this computer's accounts.
          limits={machineId ? null : limitsOfAccount(usage, account.adapterId, account.id)}
          repeated={repeated.has(account.id)}
        />
      ))}
    </ul>
  );
}
