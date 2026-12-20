import { useState } from "react";
import { Download, ExternalLink, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { findInstall, runAgentInstaller, useAgentInstalls } from "@/features/agent-installs";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import { BrowserOpenURL } from "../../../../wailsjs/runtime/runtime";

type MissingProviderRowProps = {
  id: string;
  name: string;
  description?: string;
  homepage?: string;
  chat?: boolean;
};

/** A provider whose CLI isn't on this machine, with its installer and guide when there are. */
export function MissingProviderRow({ id, name, description, homepage, chat }: MissingProviderRowProps) {
  const installs = useAgentInstalls();
  const row = findInstall(installs.data, id);
  const [starting, setStarting] = useState(false);

  return (
    <div className="flex items-center gap-3 border-b border-border/40 px-4 py-2.5 last:border-b-0">
      <div className="flex size-5 shrink-0 items-center justify-center">
        <AgentIcon agent={id} className="size-4" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="truncate text-[12.5px] font-medium">{name}</span>
          <span className="shrink-0 text-[10.5px] text-muted-foreground/70">{chat ? "Chat" : "Terminal"}</span>
        </div>
        {description ? (
          <div className="mt-0.5 truncate text-[11.5px] text-muted-foreground">{description}</div>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {homepage ? (
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-7 text-muted-foreground"
            aria-label={`${name} guide`}
            title={homepage}
            onClick={() => BrowserOpenURL(homepage)}
          >
            <ExternalLink className="size-3.5" />
          </Button>
        ) : null}
        {row ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 gap-1.5 text-xs"
            disabled={starting}
            title={row.command}
            onClick={() => {
              setStarting(true);
              void runAgentInstaller(id).finally(() => setStarting(false));
            }}
          >
            {starting ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
            Install
          </Button>
        ) : null}
      </div>
    </div>
  );
}
