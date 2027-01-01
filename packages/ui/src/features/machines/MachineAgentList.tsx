import { Button } from "@/components/ui/button";
import { runAgentInstaller, runAgentSignIn } from "@/features/agent-installs";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import type { AgentCLI } from "@/lib/providers";
import type { AgentInstall } from "@/lib/agentInstalls";
import { agentStatus } from "@/lib/agentStatus";
import { cn } from "@/lib/utils";
import { useMachineAgentInstalls, useMachineAgents } from "@/queries";
import { uiStore } from "@/store/ui";

/** The terminal it runs in is in the workspace, behind Settings. */
async function setUp(started: Promise<boolean>) {
  if (await started) uiStore.set({ appMode: "workspace" });
}

/** The agents a machine has, and the main ones it could: each is installed and signed in to there. */
export function MachineAgentList({ machineId }: { machineId: string }) {
  const { data, isError } = useMachineAgents(machineId);
  const { data: checked, isError: unchecked } = useMachineAgentInstalls(machineId);
  const installs = checked as AgentInstall[] | null | undefined;
  const agents = ((data as AgentCLI[] | null | undefined) ?? []).filter((a) => a.available || a.essential);
  if (isError) return <p className="mt-3 text-xs text-destructive">Could not list its agents.</p>;
  return (
    <ul className="mt-3 min-h-8 space-y-0.5 border-t border-border/40 pt-2">
      {agents.map((a) => {
        const install = installs?.find((i) => i.adapterId === a.id);
        const status = agentStatus(!!a.available, install);
        // Until it is checked nothing is offered: most are signed in already.
        const known = !!installs || unchecked;
        return (
          <li key={a.id} className="flex h-8 items-center gap-2.5 text-sm">
            <AgentIcon agent={a.id} className="size-3.5 shrink-0" />
            <span className="min-w-0 flex-1 truncate">{a.name}</span>
            <span className={cn("min-w-0 truncate text-xs", status.tone === "warn" ? "text-status-waiting" : "text-muted-foreground")}>
              {a.available && !known ? "Checking…" : status.label}
            </span>
            {!a.available ? (
              <Button size="sm" variant="outline" onClick={() => void setUp(runAgentInstaller(a.id, undefined, machineId))}>
                Install
              </Button>
            ) : known && status.tone !== "ok" ? (
              <Button size="sm" variant="outline" onClick={() => void setUp(runAgentSignIn(a.id, undefined, machineId))}>
                Sign in
              </Button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
