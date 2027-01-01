import { useState } from "react";
import { Download, ExternalLink, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { runAgentInstaller } from "@/features/agent-installs";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import type { AgentCLI } from "@/lib/providers";
import { cn } from "@/lib/utils";
import { BrowserOpenURL } from "../../../../wailsjs/runtime/runtime";
import { providerAbilities } from "./providerList";

/** An agent that isn't on this machine: its installer, or where to get it. */
export function MissingProviderRow({
  cli,
  className = "px-5",
  onInstall = () => runAgentInstaller(cli.id),
}: {
  cli: AgentCLI;
  className?: string;
  /** Runs its installer: here, unless it is for another computer. */
  onInstall?: () => Promise<unknown>;
}) {
  const [starting, setStarting] = useState(false);
  const { homepage, installCommand } = cli;

  return (
    <div className={cn("flex items-center gap-3 py-2.5", className)}>
      <AgentIcon agent={cli.id} className="size-4" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="truncate text-sm font-medium">{cli.name}</span>
          <span className="shrink-0 text-meta text-muted-foreground/80">{providerAbilities(cli)[0]}</span>
        </div>
        {cli.description ? (
          <p className="truncate text-xs text-muted-foreground">{cli.description}</p>
        ) : null}
      </div>
      {homepage ? (
        <Button
          size="sm"
          variant="ghost"
          className="shrink-0 px-2 text-muted-foreground"
          title={homepage}
          onClick={() => BrowserOpenURL(homepage)}
        >
          Guide
          <ExternalLink className="size-3" />
        </Button>
      ) : null}
      {installCommand ? (
        <Button
          size="sm"
          variant="outline"
          className="shrink-0"
          title={installCommand}
          disabled={starting}
          onClick={() => {
            setStarting(true);
            void onInstall().finally(() => setStarting(false));
          }}
        >
          {starting ? <Loader2 className="size-3 animate-spin" /> : <Download className="size-3" />}
          Install
        </Button>
      ) : null}
    </div>
  );
}
