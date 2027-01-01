import { toast } from "sonner";
import { createPanelTerminalSession, showSessionBelow } from "@/lib/terminalPanel";
import { uiStore, type SessionInfo } from "@/store/ui";
import { CallAppExtension, SetProjectPackageManager, WriteSession } from "../../../wailsjs/go/main/App";
import { rememberScriptTerminal, scriptTerminal } from "./scriptPrefs";

/** The extension whose settings hold the user's own scripts. */
export const USER_SCRIPTS_EXTENSION = "script-runner";

export type UserScript = { name: string; command: string };

function fail(e: unknown, fallback: string) {
  toast.error(String((e as { message?: string })?.message || e || fallback));
}

/**
 * Run a project script in its own terminal under the work in front. A
 * script that is still running is shown, not started twice. `key` names the
 * terminal it reuses when that isn't the script's name (install, clean).
 */
export async function runProjectScript(opts: {
  projectId: string;
  dir: string;
  name: string;
  command: string;
  running: boolean;
  key?: string;
}) {
  const { projectId, dir, name, command: cmd, running } = opts;
  const key = opts.key ?? name;
  if (!cmd) return;
  try {
    const prior = scriptTerminal(dir, key);
    let session: SessionInfo | undefined = prior
      ? uiStore.get().sessions.find((s) => s.id === prior)
      : undefined;
    if (session && running) {
      await showSessionBelow(session);
      return;
    }
    if (!session) {
      session = await createPanelTerminalSession(projectId, name, dir);
      rememberScriptTerminal(dir, key, session.id);
    }
    await showSessionBelow(session);
    await WriteSession(session.id, `${cmd}\n`);
  } catch (e) {
    fail(e, `Could not run ${name}`);
  }
}

/** Store the project's package manager for its scripts ("" goes back to the detected one). */
export async function setPackageManager(projectId: string, pm: string) {
  try {
    await SetProjectPackageManager(projectId, pm);
  } catch (e) {
    fail(e, "Could not switch the package manager");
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
