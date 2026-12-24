import { useState } from "react";
import { Download, ExternalLink, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { runAgentInstaller } from "@/features/agent-installs";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import type { AgentCLI } from "@/lib/providers";
import { BrowserOpenURL } from "../../../../wailsjs/runtime/runtime";
import { providerAbilities } from "./providerList";

/** An agent that isn't on this machine: its installer, or where to get it. */
export function MissingProviderRow({ cli }: { cli: AgentCLI }) {
  const [starting, setStarting] = useState(false);
  const { homepage, installCommand } = cli;

  return (
    <div className="flex items-center gap-3 px-4 py-2.5">
      <AgentIcon agent={cli.id} className="size-4" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="truncate text-[12.5px] font-medium">{cli.name}</span>
          <span className="shrink-0 text-[11px] text-muted-foreground/80">{providerAbilities(cli)[0]}</span>
        </div>
        {cli.description ? (
          <p className="truncate text-[11.5px] text-muted-foreground">{cli.description}</p>
        ) : null}
      </div>
      {homepage ? (
        <Button
          size="sm"
          variant="ghost"
          className="h-7 shrink-0 gap-1.5 px-2 text-[11.5px] text-muted-foreground"
          title={homepage}
          onClick={() => BrowserOpenURL(homepage)}
        >
          {installCommand ? "About" : "Get it"}
          <ExternalLink className="size-3" />
        </Button>
      ) : null}
      {installCommand ? (
        <Button
          size="sm"
          variant="outline"
          className="h-7 shrink-0 gap-1.5 text-[11.5px]"
          title={installCommand}
          disabled={starting}
          onClick={() => {
            setStarting(true);
            void runAgentInstaller(cli.id).finally(() => setStarting(false));
          }}
        >
          {starting ? <Loader2 className="size-3 animate-spin" /> : <Download className="size-3" />}
          Install
        </Button>
      ) : null}
    </div>
  );
}
