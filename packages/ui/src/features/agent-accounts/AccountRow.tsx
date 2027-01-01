import { LogIn, MoreHorizontal, Pencil, RefreshCw, Trash2, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/icon-button";
import type { UsageLimits } from "@/features/usage/types";
import { accountAbout, accountName, OWN_ACCOUNT, type AgentAccount } from "@/lib/agentAccounts";
import { cn } from "@/lib/utils";
import { AccountUsage } from "./AccountUsage";
import { chooseAccount, recheckAccount, removeAccount, renameAccount, signInToAccount } from "./manageAccounts";

type AccountRowProps = {
  account: AgentAccount;
  machineId: string;
  limits?: UsageLimits | null;
  /** Another account here is signed in as the same person. */
  repeated: boolean;
};

/** One of an agent's accounts in Settings. */
export function AccountRow({ account, machineId, limits, repeated }: AccountRowProps) {
  const name = accountName(account);
  const own = account.id === OWN_ACCOUNT;
  const signIn = () => void signInToAccount(account.adapterId, account.id, machineId);
  return (
    <li className="flex min-h-9 items-center gap-2.5 px-2.5 py-1">
      <UserRound className={cn("size-3.5 shrink-0", account.active ? "text-primary" : "text-muted-foreground")} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="min-w-0 truncate text-sm" data-truncate-title>
            {name}
          </span>
          {account.active ? (
            <span className="shrink-0 rounded bg-primary/15 px-1.5 py-0.5 text-micro font-medium text-primary">New sessions</span>
          ) : null}
        </div>
        <p className={cn("truncate text-xs text-muted-foreground", !account.signedIn && "text-status-waiting")}>
          {accountAbout(account)}
          {repeated ? " · Same login as another account" : ""}
          {account.sessions > 0 ? ` · ${account.sessions} open` : ""}
        </p>
      </div>
      {account.signedIn ? <AccountUsage limits={limits} /> : null}
      {!account.signedIn && !account.problem ? (
        <Button size="sm" variant="secondary" onClick={signIn}>
          <LogIn className="size-3" />
          Sign in
        </Button>
      ) : account.active ? null : (
        <Button
          size="sm"
          variant="ghost"
          className="px-2 text-muted-foreground"
          title="New sessions run on this account. Open ones stay on theirs."
          onClick={() => void chooseAccount(account, machineId)}
        >
          Use
        </Button>
      )}
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <IconButton size="md" label={`${name} options`} className="[&_svg]:size-3.5">
            <MoreHorizontal />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-[11rem]">
          <DropdownMenuItem onSelect={signIn}>
            <LogIn className="size-3.5 opacity-70" />
            {account.signedIn ? "Sign in as someone else" : "Sign in"}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void recheckAccount(account.adapterId, machineId)}>
            <RefreshCw className="size-3.5 opacity-70" />
            Check again
          </DropdownMenuItem>
          {own ? null : (
            <>
              <DropdownMenuItem onSelect={() => void renameAccount(account, machineId)}>
                <Pencil className="size-3.5 opacity-70" />
                Rename
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem tone="danger" onSelect={() => void removeAccount(account, machineId)}>
                <Trash2 className="size-3.5 opacity-70" />
                Remove account
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}
