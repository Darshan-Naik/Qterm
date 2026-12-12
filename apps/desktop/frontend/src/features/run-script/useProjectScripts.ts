import { useQuery } from "qortex-query-react";
import { FsMtimeAbsolute, FsReadAbsolute, ListUpdateRisk } from "../../../wailsjs/go/main/App";
import { LOCK_FILES, parsePackageJson, pickPackageManager, type ProjectScripts } from "./scripts";

const SCRIPTS_STALE_MS = 5_000;

async function loadProjectScripts(dir: string): Promise<ProjectScripts | null> {
  const file = await FsReadAbsolute(`${dir}/package.json`);
  if (file?.kind !== "text" || !file.content) return null;
  const parsed = parsePackageJson(file.content);
  if (!parsed) return null;
  const present = await Promise.all(
    LOCK_FILES.map(async ([name, pm]) => ((await FsMtimeAbsolute(`${dir}/${name}`)) > 0 ? pm : null))
  );
  const locks = present.filter((pm): pm is NonNullable<typeof pm> => pm !== null);
  return { scripts: parsed.scripts, packageManager: pickPackageManager(parsed.declared, locks) };
}

/** package.json scripts for a directory. Opens on the last answer and refreshes behind it. */
export function useProjectScripts(dir: string, open: boolean) {
  return useQuery(["project-scripts", dir], {
    fetcher: () => loadProjectScripts(dir),
    enabled: open && !!dir,
    staleTime: SCRIPTS_STALE_MS,
    refetchOnSubscribe: "stale",
  });
}

/** Terminals running a command right now (refreshed each time the menu opens). */
export function useBusyTerminals(open: boolean) {
  return useQuery(["busy-terminals"], {
    fetcher: async () => {
      const risk = await ListUpdateRisk();
      return (risk?.busy ?? []).map((b) => String(b?.id || ""));
    },
    enabled: open,
    persist: false,
    staleTime: 0,
    refetchOnSubscribe: "always",
  });
}
