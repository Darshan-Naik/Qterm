import { useEffect } from "react";
import { useQuery } from "qortex-query-react";
import { FsMtimeAbsolute, FsReadAbsolute, ListUpdateRisk } from "../../../wailsjs/go/main/App";
import {
  GO_STANDARD_SCRIPTS,
  LOCK_FILES,
  parseMakefileTargets,
  parsePackageJson,
  pickPackageManager,
  type ProjectScripts,
} from "./scripts";

const SCRIPTS_STALE_MS = 5_000;

async function loadProjectScripts(dir: string): Promise<ProjectScripts | null> {
  const root = dir.replace(/\/+$/, "");
  if (!root) return null;

  const pkg = await FsReadAbsolute(`${root}/package.json`);
  if (pkg?.kind === "text" && pkg.content) {
    const parsed = parsePackageJson(pkg.content);
    if (parsed && parsed.scripts.length > 0) {
      const present = await Promise.all(
        LOCK_FILES.map(async ([name, pm]) => ((await FsMtimeAbsolute(`${root}/${name}`)) > 0 ? pm : null))
      );
      const locks = present.filter((pm): pm is NonNullable<typeof pm> => pm !== null);
      const pm = pickPackageManager(parsed.declared, locks);
      return { scripts: parsed.scripts, packageManager: pm, badge: pm };
    }
  }

  const [makefile, goModMtime] = await Promise.all([
    FsReadAbsolute(`${root}/Makefile`),
    FsMtimeAbsolute(`${root}/go.mod`),
  ]);
  const scripts: string[] = [];
  const commands: Record<string, string> = {};
  const add = (name: string, cmd: string) => {
    if (name in commands) return;
    scripts.push(name);
    commands[name] = cmd;
  };
  if (makefile?.kind === "text" && makefile.content) {
    for (const target of parseMakefileTargets(makefile.content)) {
      add(target, `make ${target}`);
    }
  }
  const hasGoMod = goModMtime > 0;
  if (hasGoMod) {
    for (const [name, cmd] of GO_STANDARD_SCRIPTS) add(name, cmd);
  }
  if (scripts.length > 0) {
    return {
      scripts,
      packageManager: null,
      commands,
      badge: hasGoMod ? "go" : "make",
    };
  }
  return null;
}

/** Project scripts for a directory. Pre-warmed on selection and refreshed when the menu opens. */
export function useProjectScripts(dir: string, open: boolean) {
  const result = useQuery(["project-scripts", dir], {
    fetcher: () => loadProjectScripts(dir),
    enabled: !!dir,
    staleTime: SCRIPTS_STALE_MS,
    persist: false,
    refetchOnSubscribe: "stale",
  });
  useEffect(() => {
    if (open && dir) void result.refetch();
  }, [open, dir]);
  return result;
}

/** Terminals running a command right now (refreshed each time the menu opens). */
export function useBusyTerminals(open: boolean) {
  const result = useQuery(["busy-terminals"], {
    fetcher: async () => {
      const risk = await ListUpdateRisk();
      return (risk?.busy ?? []).map((b) => String(b?.id || ""));
    },
    enabled: false,
    persist: false,
    staleTime: 0,
    refetchOnSubscribe: "always",
  });
  useEffect(() => {
    if (open) void result.refetch();
  }, [open]);
  return result;
}
