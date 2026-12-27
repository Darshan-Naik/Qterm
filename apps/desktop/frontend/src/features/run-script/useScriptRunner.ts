import { useMemo } from "react";
import { selectActiveProjectId } from "@/lib/activeProject";
import { gitFolder } from "@/lib/checkout";
import { useUI } from "@/store/ui";
import { useBusyTerminals } from "./busyTerminals";
import { runProjectScript, setPackageManager, stopScript } from "./runScript";
import { rememberScriptRun, toggleScriptPin, useLastRuns, usePinnedScripts, useScriptTerminals } from "./scriptPrefs";
import { nextPackageManager, recentNames, type Action } from "./scripts";
import { useProjectScripts } from "./useProjectScripts";

/** The project in front: what it can run, what is running, and running it. */
export function useScriptRunner(open: boolean) {
  const projectId = useUI(selectActiveProjectId);
  const dir = useUI((s) => {
    const session = s.sessions.find((x) => x.id === s.focusedSessionId);
    if (session && session.projectId === projectId && session.cwd) return session.cwd;
    return projectId ? gitFolder(s, projectId, session ? null : s.focusedSessionId) : "";
  });
  const { data, isLoading, refetch } = useProjectScripts(projectId ?? "", dir, open);
  const busy = useBusyTerminals(open);
  const pinned = usePinnedScripts(dir);
  const terminals = useScriptTerminals(dir);
  const lastRuns = useLastRuns(dir);

  const commands = useMemo(() => new Map((data?.scripts ?? []).map((s) => [s.name, s.command])), [data]);
  const recent = useMemo(() => recentNames(lastRuns), [lastRuns]);
  const running = useMemo(() => {
    const out = new Set<string>();
    for (const [key, id] of Object.entries(terminals)) if (busy.has(id)) out.add(key);
    return out;
  }, [busy, terminals]);

  const start = (key: string, name: string, command: string | undefined) => {
    if (!projectId || !command) return Promise.resolve();
    return runProjectScript({ projectId, dir, name, command, running: running.has(key), key });
  };

  const run = (name: string) => {
    if (commands.has(name)) rememberScriptRun(dir, name);
    return start(name, name, commands.get(name));
  };

  const stop = (key: string) => {
    const id = terminals[key];
    return id ? stopScript(id) : Promise.resolve();
  };

  return {
    projectId,
    dir,
    data,
    loading: isLoading && !data,
    commands,
    running,
    pinned,
    recent,
    run,
    stop,
    runAction: (key: string, action: Action) => start(key, action.label, action.command),
    // One at a time: each opens its terminal beside the last.
    runAll: async (names: string[]) => {
      for (const name of names) await run(name);
    },
    stopAll: async (names: string[]) => {
      for (const name of names) await stop(name);
    },
    togglePin: (name: string) => toggleScriptPin(dir, name),
    cyclePackageManager: async () => {
      if (!projectId || !data?.packageManager) return;
      await setPackageManager(projectId, nextPackageManager(data.packageManager, data.detectedPackageManager));
      void refetch();
    },
  };
}
