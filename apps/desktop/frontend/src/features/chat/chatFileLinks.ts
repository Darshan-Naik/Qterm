import { openDiffViewer, openFileViewer } from "@/features/files/open";
import { relativeTo } from "./toolInput";

function absolute(cwd: string, path: string): string {
  if (path.startsWith("/") || !cwd) return path;
  return `${cwd.replace(/\/+$/, "")}/${path.replace(/^\.\//, "")}`;
}

/** Opens a file a step read or changed, absolute or relative to the session's folder. */
export function openChatFile(cwd: string, path: string) {
  openFileViewer({ projectId: null, path: absolute(cwd, path) });
}

/** Opens the working-tree diff of a file the agent changed; a file outside the folder opens as a file. */
export function openChatDiff(projectId: string, cwd: string, path: string) {
  const rel = relativeTo(cwd, path);
  if (rel.startsWith("/") || !cwd || !projectId) {
    openChatFile(cwd, path);
    return;
  }
  openDiffViewer({ projectId, repoPath: cwd, path: rel, staged: false });
}
