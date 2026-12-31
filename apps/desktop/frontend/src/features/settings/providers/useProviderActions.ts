import { useEffect, useState } from "react";
import { toast } from "sonner";
import { confirm } from "@/lib/confirm";
import { errorMessage } from "@/lib/errorMessage";
import { providerLabel, type AgentCLI } from "@/lib/providers";
import { invalidateAgentCLIs } from "@/queries";
import { EventsOn } from "../../../../wailsjs/runtime/runtime";
import {
  DefaultAdapterID,
  GetScrollback,
  InstallAgentCLI,
  RunAgentSignIn,
  SaveDefaultAdapterID,
  SetProviderEnabled,
  UninstallAgentCLI,
} from "../../../../wailsjs/go/main/App";

export type ProviderSignInRun = {
  sessionId: string;
  output: string;
  done: boolean;
  code?: number;
};

const MAX_SIGN_IN_LOG = 12_000;

function decodeOutput(data: string): string {
  try {
    const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
    return new TextDecoder().decode(bytes)
      .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "")
      .replace(/\r/g, "")
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
  } catch {
    return "";
  }
}

/** Changing a provider: which one is busy, and what can be done to it. */
export function useProviderActions(onChanged: () => void) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [signIns, setSignIns] = useState<Record<string, ProviderSignInRun>>({});

  useEffect(() => {
    const offData = EventsOn("pty:data", (event: { sessionId?: string; data?: string }) => {
      if (!event?.sessionId || !event.data) return;
      const chunk = decodeOutput(event.data);
      if (!chunk) return;
      setSignIns((current) => {
        const hit = Object.entries(current).find(([, run]) => run.sessionId === event.sessionId);
        if (!hit) return current;
        const [adapterId, run] = hit;
        return { ...current, [adapterId]: { ...run, output: (run.output + chunk).slice(-MAX_SIGN_IN_LOG) } };
      });
    });
    const offExit = EventsOn("pty:exit", (event: { sessionId?: string; code?: number }) => {
      if (!event?.sessionId) return;
      setSignIns((current) => {
        const hit = Object.entries(current).find(([, run]) => run.sessionId === event.sessionId);
        if (!hit) return current;
        const [adapterId, run] = hit;
        return { ...current, [adapterId]: { ...run, done: true, code: event.code } };
      });
      invalidateAgentCLIs();
      onChanged();
    });
    return () => {
      offData();
      offExit();
    };
  }, [onChanged]);

  const run = async (cli: AgentCLI, failed: string, work: () => Promise<unknown>) => {
    setBusyId(cli.id);
    try {
      await work();
    } catch (e) {
      toast.error(errorMessage(e, failed));
    } finally {
      setBusyId(null);
      invalidateAgentCLIs();
      onChanged();
    }
  };

  return {
    busyId,
    signIns,
    setEnabled: (cli: AgentCLI, enabled: boolean) =>
      run(cli, "Couldn't update the provider", async () => {
        const before = await DefaultAdapterID();
        await SetProviderEnabled(cli.id, enabled);
        const after = await DefaultAdapterID();
        // Turned off, the default passes to another agent.
        if (!enabled && after && after !== before) toast.message(`${providerLabel(after)} is now the default`);
      }),
    makeDefault: (cli: AgentCLI) =>
      run(cli, "Couldn't change the default", () => SaveDefaultAdapterID(cli.id)),
    connect: (cli: AgentCLI) =>
      run(cli, "Couldn't connect", async () => {
        await InstallAgentCLI(cli.id);
        toast.success(`${cli.name} connected`);
      }),
    signIn: async (cli: AgentCLI) => {
      if (signIns[cli.id] && !signIns[cli.id].done) return;
      setSignIns((current) => ({ ...current, [cli.id]: { sessionId: "", output: "Starting sign-in…", done: false } }));
      try {
        const sessionId = await RunAgentSignIn(cli.id);
        setSignIns((current) => ({
          ...current,
          [cli.id]: { ...(current[cli.id] ?? { output: "", done: false }), sessionId },
        }));
        const snapshot = (await GetScrollback(sessionId)) as { data?: string };
        const output = snapshot?.data ? decodeOutput(snapshot.data) : "";
        if (output) {
          setSignIns((current) => ({
            ...current,
            [cli.id]: { ...current[cli.id], output: output.slice(-MAX_SIGN_IN_LOG) },
          }));
        }
      } catch (e) {
        setSignIns((current) => ({
          ...current,
          [cli.id]: { ...(current[cli.id] ?? { sessionId: "", output: "", done: false }), done: true },
        }));
        toast.error(errorMessage(e, "Couldn't start the sign-in"));
      }
    },
    disconnect: async (cli: AgentCLI) => {
      const ok = await confirm({
        title: `Disconnect ${cli.name}?`,
        description: "Live status from its terminal sessions will stop.",
        confirmLabel: "Disconnect",
        destructive: true,
      });
      if (ok) await run(cli, "Couldn't disconnect", () => UninstallAgentCLI(cli.id));
    },
  };
}

export type ProviderActions = ReturnType<typeof useProviderActions>;
