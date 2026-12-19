import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { findInstall, runAgentInstaller, useAgentInstalls } from "@/features/agent-installs";
import { AgentIcon } from "@/features/sidebar/AgentIcon";

type MissingProviderRowProps = { id: string; name: string };

/** A provider whose CLI isn't on this machine, with its installer when there is one. */
export function MissingProviderRow({ id, name }: MissingProviderRowProps) {
  const installs = useAgentInstalls();
  const row = findInstall(installs.data, id);
  const [starting, setStarting] = useState(false);

  return (
    <div className="flex items-center gap-3 border-b border-border/40 px-4 py-2.5 last:border-b-0">
      <div className="flex size-5 shrink-0 items-center justify-center opacity-65">
        <AgentIcon agent={id} className="size-3.5" />
      </div>
      <div className="min-w-0 flex-1 opacity-65">
        <div className="flex items-center gap-2">
          <span className="truncate text-[12.5px] font-medium">{name}</span>
          <code className="rounded bg-muted/60 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
            {id}
          </code>
        </div>
        {row ? (
          <div className="mt-0.5 truncate font-mono text-[10.5px] text-muted-foreground">{row.command}</div>
        ) : null}
      </div>
      {row ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 shrink-0 gap-1.5 text-xs"
          disabled={starting}
          onClick={() => {
            setStarting(true);
            void runAgentInstaller(id).finally(() => setStarting(false));
          }}
        >
          {starting ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
          Install
        </Button>
      ) : (
        <span className="shrink-0 text-[11px] text-muted-foreground">Not installed</span>
      )}
    </div>
  );
}
