import type { ReactNode, RefObject } from "react";
import { Check } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { limitsOfAccount, useLiveUsage } from "@/features/usage/liveUsage";
import { accountAbout, accountName, type AgentAccount } from "@/lib/agentAccounts";
import { AccountUsage } from "./AccountUsage";

type AccountMenuProps = {
  accounts: readonly AgentAccount[];
  /** The one ticked. */
  value?: string;
  onPick: (accountId: string) => void;
  machineId?: string;
  /** Why none can be picked right now. */
  blocked?: string;
  align?: "start" | "end";
  /** Where the keyboard goes once it closes, when not back to the button: the box being typed in. */
  backTo?: RefObject<{ focus: () => void } | null>;
  children: ReactNode;
};

/** A menu of an agent's accounts, with how much of each plan is used. `children` is the button that opens it. */
export function AccountMenu({ accounts, value, onPick, machineId = "", blocked, align = "end", backTo, children }: AccountMenuProps) {
  const usage = useLiveUsage();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align={align} side="top" className="max-h-96 w-72 overflow-y-auto"
        onCloseAutoFocus={(e) => {
          if (!backTo?.current) return;
          e.preventDefault();
          backTo.current.focus();
        }}
      >
        {blocked ? <p className="px-2 py-1 text-meta text-muted-foreground">{blocked}</p> : null}
        {accounts.map((account) => (
          <DropdownMenuItem
            key={account.id}
            disabled={!!blocked || !account.signedIn}
            onSelect={() => onPick(account.id)}
            className="gap-2"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate">{accountName(account)}</span>
              <span className="block truncate text-meta text-muted-foreground">{accountAbout(account)}</span>
            </span>
            <AccountUsage limits={machineId ? null : limitsOfAccount(usage, account.adapterId, account.id)} />
            <Check className={account.id === value ? "size-3.5 shrink-0 text-primary" : "invisible size-3.5 shrink-0"} />
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
