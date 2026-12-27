import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/lib/errorMessage";
import { KillSession, RunAgentCLIInstaller, RunAgentSignIn } from "../../../wailsjs/go/main/App";

export type SetupRun = { kind: "install" | "sign-in"; sessionId: string; adapterId: string; title: string };

/**
 * An agent's installer or sign-in, one at a time. Its terminal is setup's own:
 * it goes when closed or when setup moves on, rather than waiting in the
 * sidebar of someone who has never seen it.
 */
export function useSetupTerminal() {
  const [run, setRun] = useState<SetupRun | null>(null);
  const runRef = useRef<SetupRun | null>(null);

  const close = useCallback(() => {
    const open = runRef.current;
    runRef.current = null;
    setRun(null);
    if (open) void KillSession(open.sessionId).catch(() => undefined);
  }, []);
  useEffect(() => close, [close]);

  const start = useCallback(
    async (kind: "install" | "sign-in", adapterId: string, name: string) => {
      close();
      try {
        const sessionId = await (kind === "install" ? RunAgentCLIInstaller(adapterId) : RunAgentSignIn(adapterId));
        const next = { kind, sessionId, adapterId, title: kind === "install" ? `Installing ${name}` : `Signing in to ${name}` };
        runRef.current = next;
        setRun(next);
      } catch (e) {
        toast.error(errorMessage(e, kind === "install" ? "Couldn't start the installer" : "Couldn't start the sign-in"));
      }
    },
    [close]
  );

  return { run, start, close };
}
