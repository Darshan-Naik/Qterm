import { useMemo } from "react";
import { listedPlaces } from "@/lib/machineNames";
import { useHiddenMachines } from "@/lib/machines";
import { useUI } from "@/store/ui";

/** The projects and groups the sidebar lists, without those of machines kept out of it. */
export function useListedProjects() {
  const projects = useUI((s) => s.projects);
  const groups = useUI((s) => s.projectGroups);
  const hidden = useHiddenMachines();
  return useMemo(
    () => ({ projects: listedPlaces(projects, hidden), groups: listedPlaces(groups, hidden) }),
    [projects, groups, hidden]
  );
}
