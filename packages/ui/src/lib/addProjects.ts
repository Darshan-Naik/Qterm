import { toast } from "sonner";
import { errorMessage } from "@/lib/errorMessage";
import { setActiveScope } from "@/lib/sessions";
import { uiStore, type ProjectInfo } from "@/store/ui";
import { AddProject } from "../../wailsjs/go/main/App";

/**
 * Adds folders as projects and goes to the last one; a folder that is a project
 * already is only gone to. `added` is how many are new. Null when none could be.
 */
export async function addProjects(paths: readonly string[]): Promise<{ last: ProjectInfo; added: number } | null> {
  const before = new Set(uiStore.get().projects.map((p) => p.id));
  const found = new Map<string, ProjectInfo>();
  let last: ProjectInfo | null = null;
  let failure: unknown;
  for (const path of paths) {
    try {
      last = (await AddProject(path, "")) as ProjectInfo;
      found.set(last.id, last);
    } catch (e) {
      failure = e;
    }
  }
  if (!last) {
    toast.error(errorMessage(failure, "Could not add project"));
    return null;
  }
  const { projects } = uiStore.get();
  const missing = [...found.values()].filter((p) => !projects.some((x) => x.id === p.id));
  if (missing.length > 0) uiStore.set({ projects: [...projects, ...missing] });
  await setActiveScope(last.id);
  return { last, added: [...found.keys()].filter((id) => !before.has(id)).length };
}
