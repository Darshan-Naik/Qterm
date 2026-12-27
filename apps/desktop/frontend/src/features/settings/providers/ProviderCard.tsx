import { Copy, ExternalLink, LogIn, MoreHorizontal, RefreshCw, Unplug, Wrench } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Switch } from "@/components/ui/switch";
import { useProviderUpdate } from "@/features/provider-updates";
import { formatVersion, isBehind } from "@/features/provider-updates/providerUpdateModel";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import { agentStatus, type AgentStatusTone } from "@/lib/agentStatus";
import type { AgentInstall } from "@/lib/agentInstalls";
import type { AgentCLI } from "@/lib/providers";
import { cn } from "@/lib/utils";
import { openSettings } from "@/store/ui";
import { BrowserOpenURL } from "../../../../wailsjs/runtime/runtime";
import { providerAbilities } from "./providerList";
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
  onOpenTools: () => void;
};

const TONE: Record<AgentStatusTone, string> = {
  ok: "text-status-success",
  warn: "text-status-waiting",
  muted: "text-muted-foreground",
};

/** An agent on this machine: its state, and everything that can be done to it. */
export function ProviderCard({
  cli,
  install,
  enabled,
  isDefault,
  canDisable,
  actions,
  onOpenTools,
}: ProviderCardProps) {
  const update = useProviderUpdate(cli.id);
  const busy = actions.busyId === cli.id;
  const status = agentStatus(true, install);
  const signedOut = install?.authStatus === "not-signed-in";
  const needsSetup = Boolean(cli.integrated && cli.available && !cli.installed);
  const stale = Boolean(cli.integrated && cli.installed && cli.outdated);

  return (
    <div className={cn("px-4 py-3.5", isDefault && "bg-primary/[0.04]")}>
      <div className="flex items-start gap-3">
        <AgentIcon agent={cli.id} className={cn("mt-0.5 size-5", !enabled && "opacity-50")} />
        <div className={cn("min-w-0 flex-1", !enabled && "opacity-55")}>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="text-[13px] font-medium">{cli.name}</span>
            {update?.currentVersion ? (
              <span className="font-mono text-[11px] text-muted-foreground">
                {formatVersion(update.currentVersion)}
              </span>
            ) : null}
            {isDefault ? (
              <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                Default
              </span>
            ) : null}
            <span className={cn("max-w-56 truncate text-[11.5px]", TONE[status.tone])}>{status.label}</span>
            {enabled && update && isBehind(update) ? (
              <button
                type="button"
                className="cursor-pointer text-[11.5px] font-medium text-primary hover:underline"
                onClick={() => openSettings("updates")}
              >
                Update
              </button>
            ) : null}
          </div>
          {cli.description ? (
            <p className="mt-0.5 text-[12px] leading-snug text-muted-foreground">{cli.description}</p>
          ) : null}
          <p className="mt-0.5 text-[11.5px] text-muted-foreground/80">{providerAbilities(cli).join(" · ")}</p>
          {actions.signIns[cli.id] ? <ProviderSignInLog run={actions.signIns[cli.id]} name={cli.name} /> : null}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {enabled && signedOut && cli.signInCommand ? (
            <Button
              size="sm"
              variant="secondary"
              className="h-7 gap-1.5 text-[11.5px]"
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
              className="h-7 text-[11.5px]"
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
              className="h-7 px-2 text-[11.5px] text-muted-foreground"
              disabled={busy}
              onClick={() => void actions.makeDefault(cli)}
            >
              Set as default
            </Button>
          ) : null}
          {enabled ? (
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-7 text-muted-foreground"
                  disabled={busy}
                  aria-label={`${cli.name} options`}
                >
                  <MoreHorizontal className="size-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-[11rem]">
                <DropdownMenuItem disabled={!cli.installed} onSelect={onOpenTools}>
                  <Wrench className="size-3.5 opacity-70" />
                  Tools
                </DropdownMenuItem>
                {cli.signInCommand && !signedOut ? (
                  <DropdownMenuItem onSelect={() => void actions.signIn(cli)}>
                    <LogIn className="size-3.5 opacity-70" />
                    Sign in again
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
                      void navigator.clipboard.writeText(cli.path ?? "").then(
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
                        className="text-destructive focus:bg-destructive/10 focus:text-destructive"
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
    </div>
  );
}
