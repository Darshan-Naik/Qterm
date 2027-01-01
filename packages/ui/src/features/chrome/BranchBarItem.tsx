import { BranchBadge } from "@/features/git";
import { useUI } from "@/store/ui";
import { useWorkspacePlace } from "./useWorkspacePlace";

/** The branch of the checkout in front. Draws nothing outside a repository. */
export function BranchBarItem() {
  const { project, gitPath } = useWorkspacePlace();
  const focusedPaneId = useUI((s) => s.focusedPaneId);
  if (!project || !gitPath) return null;
  return <BranchBadge projectId={project.id} path={gitPath} paneId={focusedPaneId || `project:${project.id}`} />;
}
