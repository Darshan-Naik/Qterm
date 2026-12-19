import { useMemo } from "react";
import { useUI } from "@/store/ui";
import { DEFAULT_SCOPE } from "@/lib/sessions";
import { currentRailProject } from "./projectRailModel";

/** The project the one-project layout shows: the active scope, else Home. */
export function useCurrentRailProject(): string {
  const activeScope = useUI((s) => s.activeScope);
  const projects = useUI((s) => s.projects);
  const ids = useMemo(() => projects.map((p) => p.id), [projects]);
  return currentRailProject(activeScope, ids, DEFAULT_SCOPE);
}
