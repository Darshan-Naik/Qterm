import { useEffect, useState, type RefObject } from "react";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { DefaultAdapterID, InstallAgentCLI } from "../../../wailsjs/go/main/App";
import { Button } from "@/components/ui/button";
import { SettingCard } from "@/features/settings/ui/SettingCard";
import { rescanAgents, useAgentCatalog } from "@/hooks/useAgentAdapters";
import { errorMessage } from "@/lib/errorMessage";
import { invalidateAgentCLIs } from "@/queries";
import { onboardingAgentState, setupAgentPick, sortSetupAgents } from "./agentState";
import { OnboardingAgentRow } from "./OnboardingAgentRow";
import { SetupTerminal } from "./SetupTerminal";
import { useSetupTerminal } from "./useSetupTerminal";

/** The agents on this Mac, one that is signed in already picked to start with. */
export function OnboardingAgents({ picked }: { picked: RefObject<string> }) {
  // Looks again on focus: an agent installed or signed in to meanwhile shows up.
  const { clis: all, installs } = useAgentCatalog();
  // The ones here and the ones to start with; the rest wait in Settings.
  const agents = sortSetupAgents(
    (all ?? [])
      .filter((c) => c.id !== "plain" && (c.available || c.installed || c.essential))
      .map((cli) => {
        const install = installs?.find((i) => i.adapterId === cli.id);
        return {
          id: cli.id,
          cli,
          install,
          here: onboardingAgentState(cli, install).state !== "missing",
          signedIn: install?.authStatus === "connected",
        };
      })
  );
  const [pick, setPick] = useState(picked.current);
  const [defaultId, setDefaultId] = useState("");
  useEffect(() => {
    void DefaultAdapterID()
      .then(setDefaultId)
      .catch(() => undefined);
  }, []);
  const current = setupAgentPick(agents, pick, defaultId);
  useEffect(() => {
    picked.current = current;
  }, [picked, current]);

  const { run, start, close } = useSetupTerminal();
  const working = run ? agents.find((a) => a.id === run.adapterId) : undefined;
  const done = Boolean(working && (run?.kind === "install" ? working.here : working.signedIn));
  // What was just installed or signed in to is what they mean to use.
  useEffect(() => {
    if (!done || !run) return;
    setPick(run.adapterId);
    close();
  }, [done, run, close]);
  const [busyIds, setBusyIds] = useState<Set<string>>(() => new Set());
  const [refreshing, setRefreshing] = useState(false);

  const connect = async (id: string) => {
    setBusyIds((prev) => new Set(prev).add(id));
    try {
      await InstallAgentCLI(id);
      invalidateAgentCLIs();
    } catch (e: unknown) {
      toast.error(errorMessage(e, "Connect failed"));
    } finally {
      setBusyIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  const refresh = async () => {
    setRefreshing(true);
    try {
      await rescanAgents();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="w-full">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight">Pick an agent to start with</h1>
          <p className="mt-1.5 mb-6 text-[13px] leading-relaxed text-muted-foreground">
            You can use the others too, and change this in Settings.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="mt-1 h-8 gap-1.5 text-[12px] text-muted-foreground"
          disabled={refreshing}
          onClick={() => void refresh()}
        >
          <RefreshCw className={refreshing ? "size-3.5 animate-spin" : "size-3.5"} />
          Refresh
        </Button>
      </div>
      <SettingCard>
        <div role="radiogroup" aria-label="Agent" className="max-h-[300px] divide-y divide-border/50 overflow-y-auto">
          {agents.map(({ id, cli, install }) => (
            <OnboardingAgentRow
              key={id}
              cli={cli}
              install={install}
              picked={id === current}
              busy={busyIds.has(id) || run?.adapterId === id}
              onPick={() => setPick(id)}
              onConnect={() => void connect(id)}
              onInstall={() => void start("install", id, cli.name)}
              onSignIn={() => void start("sign-in", id, cli.name)}
            />
          ))}
        </div>
        {agents.length === 0 ? (
          <div className="px-3 py-5 text-[12.5px] text-muted-foreground">
            {all ? "No agents found." : "Looking for agents…"}
          </div>
        ) : null}
      </SettingCard>
      {run ? <SetupTerminal key={run.sessionId} sessionId={run.sessionId} title={run.title} onClose={close} /> : null}
    </div>
  );
}
