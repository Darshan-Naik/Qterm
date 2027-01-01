import { GetGitSnapshot } from "../../../wailsjs/go/main/App";
import { openAbsoluteFile, openDiffViewer } from "@/features/files/open";
import { diffTargetFor } from "@/features/git/diffTarget";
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

/**
 * Opens the diff of a file the agent changed, as git has it now: unstaged, or
 * staged since. False when there is none to open (it was committed or undone, or
 * the file is outside the folder), so the caller can show the change it knows of.
 */
export async function openChatDiff(projectId: string, cwd: string, path: string): Promise<boolean> {
  const rel = relativeTo(cwd, path);
  if (rel.startsWith("/") || !cwd || !projectId) return false;
  const status = await GetGitSnapshot(cwd).catch(() => null);
  const target = diffTargetFor(status?.files ?? [], rel);
  if (!target) return false;
  openDiffViewer({ projectId, repoPath: cwd, ...target });
  return true;
}
