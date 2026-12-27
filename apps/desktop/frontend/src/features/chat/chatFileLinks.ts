import { openAbsoluteFile, openDiffViewer } from "@/features/files/open";
import { splitPathAndLine } from "./markdownHelpers";
import { relativeTo } from "./toolInput";
import { findMentionedFile } from "./useMentionedFile";

function absolute(cwd: string, path: string): string {
  if (path.startsWith("/") || !cwd) return path;
  return `${cwd.replace(/\/+$/, "")}/${path.replace(/^\.\//, "")}`;
}

/**
 * Opens a file a step or a reply named, at the line it gave ("app.ts:12"). One
 * that isn't found anywhere opens as written, which says so.
 */
export function openChatFile(cwd: string, target: string) {
  const { path, line } = splitPathAndLine(target);
  void findMentionedFile(cwd, path).then((abs) => openAbsoluteFile(abs ?? absolute(cwd, path), line));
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
