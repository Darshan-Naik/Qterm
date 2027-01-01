import { Copy, ExternalLink, LogIn, LogOut, MoreHorizontal, RefreshCw, Unplug, UserRoundPlus, Wrench } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Switch } from "@/components/ui/switch";
import { AccountRows } from "@/features/agent-accounts";
import type { ProviderUpdate } from "@/features/provider-updates";
import { formatVersion, isBehind, isRunning } from "@/features/provider-updates/providerUpdateModel";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import { agentStatus, type AgentStatusTone } from "@/lib/agentStatus";
import { useAgentAccounts } from "@/lib/agentAccounts";
import { pathOnMachine } from "@/lib/machineNames";
import type { AgentInstall } from "@/lib/agentInstalls";
import type { AgentCLI } from "@/lib/providers";
import { cn } from "@/lib/utils";
import { BrowserOpenURL } from "../../../../wailsjs/runtime/runtime";
import { isHere, providerAbilities } from "./providerList";
import { ProviderSignInLog } from "./ProviderSignInLog";
import type { ProviderActions } from "./useProviderActions";

type ProviderCardProps = {
  cli: AgentCLI;
  install: AgentInstall | undefined;
  enabled: boolean;
  isDefault: boolean;
  /** Off for the last agent still switched on. */
  canDisable: boolean;
  actions: ProviderActions;
  update: ProviderUpdate | undefined;
  /** False while its sign-in is still being looked up. */
  checked?: boolean;
  /** The computer it is on, "" for this one. */
  machineId: string;
  /** Signs in to one more account of it. */
  onAddAccount: () => void;
  /** Its tools are only shown for this computer's agents. */
  onOpenTools?: () => void;
};

const TONE: Record<AgentStatusTone, string> = {
  ok: "text-status-success",
  warn: "text-status-waiting",
  muted: "text-muted-foreground",
};

/** An agent on a computer: its state, and everything that can be done to it. */
export function ProviderCard({
  cli,
  install,
  enabled,
  isDefault,
  canDisable,
  actions,
  update,
  checked = true,
  machineId,
  onAddAccount,
  onOpenTools,
}: ProviderCardProps) {
  const busy = actions.busyId === cli.id;
  const accounts = useAgentAccounts(cli.id, machineId, Boolean(cli.features?.accounts));
  const several = (accounts?.length ?? 0) > 1;
  const inUse = accounts?.find((a) => a.active);
  const own = agentStatus(true, install);
  // With several, how it stands is how the one in use does, and each signs in on its own row.
  const status: ReturnType<typeof agentStatus> = several && inUse
    ? { ...own, label: `${accounts?.length} accounts`, tone: inUse.signedIn ? "ok" : "warn" }
    : own;
  const signedOut = !several && install?.authStatus === "not-signed-in";
  const needsSetup = Boolean(cli.integrated && cli.available && !cli.installed);
  const stale = Boolean(cli.integrated && cli.installed && cli.outdated);

  return (
    <div className={cn("px-5 py-3.5", isDefault && "bg-primary/[0.04]")}>
      <div className="flex items-start gap-3">
        <AgentIcon agent={cli.id} className={cn("mt-0.5 size-5", !enabled && "opacity-50")} />
        <div className={cn("min-w-0 flex-1", !enabled && "opacity-55")}>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="text-sm font-medium">{cli.name}</span>
            {update?.currentVersion ? (
              <span className="font-mono text-meta text-muted-foreground">
                {formatVersion(update.currentVersion)}
              </span>
            ) : null}
            {isDefault ? (
              <span className="rounded bg-primary/15 px-1.5 py-0.5 text-micro font-medium text-primary">
                Default
              </span>
            ) : null}
            <span className={cn("max-w-56 truncate text-xs", TONE[status.tone])}>{checked ? status.label : "Checking…"}</span>
            {enabled && update && isBehind(update) ? (
              <button
                type="button"
                className="cursor-pointer text-xs font-medium text-primary hover:underline"
                disabled={busy || isRunning(update)}
                title={update.latestVersion ? `To ${formatVersion(update.latestVersion)}` : undefined}
                onClick={() => void actions.update(cli)}
              >
                {isRunning(update) || busy ? "Updating…" : "Update"}
              </button>
            ) : null}
          </div>
          {cli.description ? (
            <p className="mt-0.5 text-xs leading-snug text-muted-foreground">{cli.description}</p>
          ) : null}
          <p className="mt-0.5 text-xs text-muted-foreground/80">{providerAbilities(cli).join(" · ")}</p>
          {actions.signIns[cli.id] ? <ProviderSignInLog run={actions.signIns[cli.id]} name={cli.name} /> : null}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {enabled && signedOut && cli.signInCommand ? (
            <Button
              size="sm"
              variant="secondary"
              title={cli.signInCommand}
              onClick={() => void actions.signIn(cli)}
            >
              <LogIn className="size-3" />
              Sign in
            </Button>
          ) : null}
          {enabled && (needsSetup || stale) ? (
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => void actions.connect(cli)}
            >
              {needsSetup ? "Finish setup" : "Update integration"}
            </Button>
          ) : null}
          {enabled && !isDefault ? (
            <Button
              size="sm"
              variant="ghost"
              className="px-2 text-muted-foreground"
              disabled={busy}
              onClick={() => void actions.makeDefault(cli)}
            >
              Set as default
            </Button>
          ) : null}
          {enabled ? (
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <IconButton
                  size="md"
                  label={`${cli.name} options`}
                  className="[&_svg]:size-3.5"
                  disabled={busy}
                >
                  <MoreHorizontal />
                </IconButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-[11rem]">
                {onOpenTools ? (
                  <DropdownMenuItem disabled={!isHere(cli)} onSelect={onOpenTools}>
                    <Wrench className="size-3.5 opacity-70" />
                    Tools
                  </DropdownMenuItem>
                ) : null}
                {cli.features?.accounts ? (
                  <DropdownMenuItem onSelect={onAddAccount}>
                    <UserRoundPlus className="size-3.5 opacity-70" />
                    Add account
                  </DropdownMenuItem>
                ) : null}
                {cli.signInCommand && !signedOut && !several ? (
                  <DropdownMenuItem onSelect={() => void actions.signIn(cli)}>
                    <LogIn className="size-3.5 opacity-70" />
                    {install?.authStatus === "connected" ? "Sign in as someone else" : "Sign in"}
                  </DropdownMenuItem>
                ) : null}
                {cli.signOutCommand && !several && install?.authStatus === "connected" ? (
                  <DropdownMenuItem onSelect={() => void actions.signOut(cli)}>
                    <LogOut className="size-3.5 opacity-70" />
                    Sign out
                  </DropdownMenuItem>
                ) : null}
                {cli.homepage ? (
                  <DropdownMenuItem onSelect={() => BrowserOpenURL(cli.homepage ?? "")}>
                    <ExternalLink className="size-3.5 opacity-70" />
                    Open guide
                  </DropdownMenuItem>
                ) : null}
                {cli.path ? (
                  <DropdownMenuItem
                    onSelect={() =>
                      void navigator.clipboard.writeText(pathOnMachine(cli.path ?? "")).then(
                        () => toast.success("CLI path copied"),
                        () => toast.error("Couldn't copy the path")
                      )
                    }
                  >
                    <Copy className="size-3.5 opacity-70" />
                    Copy CLI path
                  </DropdownMenuItem>
                ) : null}
                {cli.integrated ? (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem disabled={!cli.available} onSelect={() => void actions.connect(cli)}>
                      <RefreshCw className="size-3.5 opacity-70" />
                      Reconnect hooks
                    </DropdownMenuItem>
                    {cli.installed ? (
                      <DropdownMenuItem
                        tone="danger"
                        onSelect={() => void actions.disconnect(cli)}
                      >
                        <Unplug className="size-3.5 opacity-70" />
                        Disconnect hooks
                      </DropdownMenuItem>
                    ) : null}
                  </>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
          <Switch
            className="ml-1"
            checked={enabled}
            disabled={busy || (enabled && !canDisable)}
            aria-label={`Enable ${cli.name}`}
            onCheckedChange={(next) => void actions.setEnabled(cli, next)}
          />
        </div>
      </div>
      <AccountRows accounts={accounts} machineId={machineId} className="ml-8" />
    </div>
  );
}
