import { accountName, OWN_ACCOUNT, useAgentAccounts } from "@/lib/agentAccounts";
import { headlineWindow } from "./headline";
import { limitsOfAccount, useLiveUsage } from "./liveUsage";
import type { AgentUsageReport } from "./types";
import { UsageWindowRow } from "./UsageWindowRow";

/** What is left on the agent's other accounts, a line each. Nothing for an agent with one. */
export function OtherAccounts({ report }: { report: AgentUsageReport }) {
  const usage = useLiveUsage();
  const has = !!report.accountId || !!usage.accounts?.some((a) => a.adapterId === report.adapterId);
  const accounts = useAgentAccounts(report.adapterId, "", has);
  if (!has || !accounts || accounts.length < 2) return null;
  const shown = report.accountId || OWN_ACCOUNT;
  const rows = accounts.flatMap((account) => {
    const window = account.id === shown ? null : headlineWindow(limitsOfAccount(usage, report.adapterId, account.id)?.windows);
    return window ? [{ id: account.id, window: { ...window, label: `${accountName(account)} · ${window.label}` } }] : [];
  });
  if (rows.length === 0) return null;
  return (
    <div className="space-y-2 border-t border-border/40 pt-2">
      {rows.map((row) => (
        <UsageWindowRow key={row.id} window={row.window} />
      ))}
    </div>
  );
}
