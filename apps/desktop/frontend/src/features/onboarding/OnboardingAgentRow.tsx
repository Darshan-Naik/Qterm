import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import type { AgentInstall } from "@/lib/agentInstalls";
import type { AgentCLI } from "@/lib/providers";
import { onboardingAgentState } from "./agentState";

type OnboardingAgentRowProps = {
  cli: AgentCLI;
  install: AgentInstall | undefined;
  busy: boolean;
  onConnect: (id: string) => void;
};

/** One agent: on, to connect, or how to get it. */
export function OnboardingAgentRow({ cli, install, busy, onConnect }: OnboardingAgentRowProps) {
  const { state, detail } = onboardingAgentState(cli, install);
  const command = cli.installCommand;

  const copy = () => {
    if (!command) return;
    void navigator.clipboard.writeText(command).then(
      () => toast.success("Install command copied"),
      () => toast.error("Could not copy")
    );
  };

  return (
    <div className="flex items-center gap-3 px-3 py-2.5">
      <AgentIcon agent={cli.id} className="size-5 rounded-[4px]" />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          <div className="truncate text-[13px] font-medium">{cli.name}</div>
          {state === "ready" ? (
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-status-success/12 px-1.5 py-0.5 text-[10.5px] font-medium text-status-success">
              <span className="size-1.5 rounded-full bg-status-success" />
              {detail}
            </span>
          ) : (
            <span className="shrink-0 text-[11px] text-muted-foreground">{detail}</span>
          )}
        </div>
        {state === "missing" && command ? (
          <code className="mt-0.5 block truncate font-mono text-[11px] text-muted-foreground" title={command}>
            {command}
          </code>
        ) : null}
      </div>
      {state === "connect" ? (
        <Button
          size="sm"
          variant="secondary"
          className="h-8 min-w-[5.5rem] rounded-lg text-[12.5px]"
          disabled={busy}
          onClick={() => onConnect(cli.id)}
        >
          {busy ? "Connecting…" : "Connect"}
        </Button>
      ) : null}
      {state === "missing" && command ? (
        <Button
          size="sm"
          variant="secondary"
          className="h-8 gap-1.5 rounded-lg text-[12.5px]"
          title="Copy the install command"
          onClick={copy}
        >
          <Copy className="size-3.5" />
          Copy
        </Button>
      ) : null}
    </div>
  );
}
