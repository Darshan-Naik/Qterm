import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { runAgentInstaller, runAgentSignIn } from "@/features/agent-installs";
import { MissingProviderRow } from "@/features/settings/providers/MissingProviderRow";
import { splitProviders } from "@/features/settings/providers/providerList";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import type { AgentInstall } from "@/lib/agentInstalls";
import { agentStatus } from "@/lib/agentStatus";
import type { AgentCLI } from "@/lib/providers";
import { cn } from "@/lib/utils";
import { useMachineAgentInstalls, useMachineAgents } from "@/queries";
import { uiStore } from "@/store/ui";

const NO_CLIS: readonly AgentCLI[] = [];

/** The terminal it runs in is in the workspace, behind Settings. */
async function setUp(started: Promise<boolean>) {
  if (await started) uiStore.set({ appMode: "workspace" });
}

/** The agents a machine has, and every other it could: each is installed and signed in to there. */
export function MachineAgentList({ machineId }: { machineId: string }) {
  const { data, isError } = useMachineAgents(machineId);
  const { data: checked, isError: unchecked } = useMachineAgentInstalls(machineId);
  const [query, setQuery] = useState("");
  const clis = (data as AgentCLI[] | null | undefined) ?? NO_CLIS;
  const installs = checked as AgentInstall[] | null | undefined;
  const { here, missing } = useMemo(
    () => splitProviders(clis, { query, filter: "all", disabled: {}, defaultId: "" }),
    [clis, query]
  );
  // Until it is checked nothing is offered: most are signed in already.
  const known = !!installs || unchecked;

  if (isError) return <p className="mt-3 text-xs text-destructive">Could not list its agents.</p>;
  return (
    <div className="mt-3 border-t border-border/40 pt-3">
      <Input
        type="search"
        controlSize="sm"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search agents"
        aria-label="Search agents"
      />
      <ul className="mt-1.5 space-y-0.5">
        {here.map((a) => {
          const status = agentStatus(true, installs?.find((i) => i.adapterId === a.id));
          return (
            <li key={a.id} className="flex h-9 items-center gap-3 text-sm">
              <AgentIcon agent={a.id} className="size-4 shrink-0" />
              <span className="min-w-0 flex-1 truncate font-medium">{a.name}</span>
              <span className={cn("min-w-0 truncate text-xs", status.tone === "warn" ? "text-status-waiting" : "text-muted-foreground")}>
                {known ? status.label : "Checking…"}
              </span>
              {known && status.tone !== "ok" ? (
                <Button size="sm" variant="outline" onClick={() => void setUp(runAgentSignIn(a.id, undefined, machineId))}>
                  Sign in
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>
      {missing.length > 0 ? (
        <>
          <div className="pb-0.5 pt-3 text-meta font-semibold uppercase tracking-[0.1em] text-muted-foreground">
            More agents
          </div>
          {missing.map((a) => (
            <MissingProviderRow
              key={a.id}
              cli={a}
              className="px-0"
              onInstall={() => setUp(runAgentInstaller(a.id, undefined, machineId))}
            />
          ))}
        </>
      ) : null}
      {here.length + missing.length === 0 ? (
        <p className="py-3 text-center text-xs text-muted-foreground">{data ? "No matching agents." : "Looking for agents…"}</p>
      ) : null}
    </div>
  );
}
