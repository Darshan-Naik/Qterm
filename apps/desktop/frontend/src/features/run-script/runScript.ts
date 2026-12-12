import { toast } from "sonner";
import { showSessionBelow } from "@/lib/terminalPanel";
import { uiStore, type SessionInfo } from "@/store/ui";
import { CallAppExtension, CreateSession, WriteSession } from "../../../wailsjs/go/main/App";
import { rememberScriptTerminal, scriptTerminal } from "./scriptPrefs";
import { scriptCommand, type PackageManager } from "./scripts";

/** The extension whose settings hold the user's own scripts. */
export const USER_SCRIPTS_EXTENSION = "script-runner";

export type UserScript = { name: string; command: string };

function fail(e: unknown, fallback: string) {
  toast.error(String((e as { message?: string })?.message || e || fallback));
}

/**
 * Run a package.json script in its own terminal under the work in front.
 * A script that is still running is shown, not started twice.
 */
export async function runProjectScript(opts: {
  projectId: string;
  dir: string;
  name: string;
  pm: PackageManager | null;
  command?: string;
  running: boolean;
}) {
  const { projectId, dir, name, pm, command, running } = opts;
  const cmd = command || (pm ? scriptCommand(pm, name) : "");
  if (!cmd) return;
  try {
    const prior = scriptTerminal(dir, name);
    let session: SessionInfo | undefined = prior
      ? uiStore.get().sessions.find((s) => s.id === prior)
      : undefined;
    if (session && running) {
      await showSessionBelow(session);
      return;
    }
    if (!session) {
      const created = await CreateSession(projectId, name, dir);
      session = {
        id: created.id,
        name: created.name,
        projectId: created.projectId || projectId,
        cwd: created.cwd,
        kind: "terminal",
        createdAt: new Date().toISOString(),
      };
      rememberScriptTerminal(dir, name, created.id);
    }
    await showSessionBelow(session);
    await WriteSession(session.id, `${cmd}\n`);
  } catch (e) {
    fail(e, `Could not run ${name}`);
  }
}

export async function showScriptTerminal(sessionId: string) {
  const session = uiStore.get().sessions.find((s) => s.id === sessionId);
  if (session) await showSessionBelow(session);
}

/** Ctrl-C in the script's terminal. */
export async function stopScript(sessionId: string) {
  try {
    await WriteSession(sessionId, "\x03");
  } catch (e) {
    fail(e, "Could not stop the script");
  }
}

async function askUserScripts(name: string, payload?: unknown) {
  const res = await CallAppExtension(
    USER_SCRIPTS_EXTENSION,
    "worker.request",
    JSON.stringify({ name, payload })
  );
  if (!res?.ok) throw new Error(res?.error || "The script runner did not answer");
  return res.result as { scripts?: UserScript[] } | undefined;
}

export async function listUserScripts(): Promise<UserScript[]> {
  const result = await askUserScripts("list");
  return Array.isArray(result?.scripts) ? result.scripts : [];
}

/** The user's own scripts run in the focused terminal. */
export async function runUserScript(script: UserScript) {
  try {
    await askUserScripts("run", { command: script.command });
  } catch (e) {
    fail(e, `Could not run ${script.name}`);
  }
}
