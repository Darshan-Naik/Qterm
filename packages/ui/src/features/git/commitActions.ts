import { toast } from "sonner";
import { confirm } from "@/lib/confirm";
import { prompt } from "@/lib/prompt";
import { invalidateGit } from "@/queries";
import {
  GitCheckoutCommit,
  GitCherryPickCommit,
  GitCreateBranchAt,
  GitCreateTag,
  GitPushTag,
  GitRevertCommit,
  GitUndoLastCommit,
} from "../../../wailsjs/go/main/App";
import type { GitGraphCommit, GitResult } from "./types";

// What the history graph's commit menu does. Each asks first when it moves
// HEAD or adds commits, reports in one toast, and refreshes the git views.

async function runOp(path: string, op: () => Promise<GitResult>, done: string): Promise<boolean> {
  try {
    const r = await op();
    invalidateGit(path);
    if (!r?.ok) {
      // Paused, not refused: the panel now has what to resolve, and its
      // continue and abort.
      if (/conflict|could not (?:revert|apply)/i.test(`${r?.stdout ?? ""}\n${r?.stderr ?? ""}`)) {
        toast.warning("It conflicts with later changes", { description: "Resolve them in the git panel, or abort." });
      } else {
        toast.error(r?.stderr || "Git command failed");
      }
      return false;
    }
    toast.success(done);
    return true;
  } catch (err) {
    toast.error(err instanceof Error ? err.message : String(err));
    return false;
  }
}

const short = (c: GitGraphCommit) => c.shortHash || c.hash.slice(0, 7);

export function copyCommitText(text: string, label: string) {
  void navigator.clipboard?.writeText(text).then(
    () => toast.success(`${label} copied`),
    () => toast.error("Could not copy")
  );
}

export async function checkoutCommit(path: string, c: GitGraphCommit) {
  const ok = await confirm({
    title: `Check out ${short(c)}?`,
    description: "HEAD will be detached at this commit.",
    confirmLabel: "Check out",
  });
  if (ok) await runOp(path, () => GitCheckoutCommit(path, c.hash), `Checked out ${short(c)}`);
}

export async function revertCommit(path: string, c: GitGraphCommit) {
  const ok = await confirm({
    title: `Revert ${short(c)}?`,
    description: "A new commit will undo its changes.",
    confirmLabel: "Revert",
  });
  if (ok) await runOp(path, () => GitRevertCommit(path, c.hash), `Reverted ${short(c)}`);
}

export async function cherryPickCommit(path: string, c: GitGraphCommit) {
  const ok = await confirm({
    title: `Cherry-pick ${short(c)}?`,
    description: "Its changes will be committed on the current branch.",
    confirmLabel: "Cherry-pick",
  });
  if (ok) await runOp(path, () => GitCherryPickCommit(path, c.hash), `Cherry-picked ${short(c)}`);
}

export async function createBranchAt(path: string, c: GitGraphCommit) {
  const name = await prompt({
    title: `New branch at ${short(c)}`,
    placeholder: "Branch name",
    confirmLabel: "Create",
  });
  if (!name?.trim()) return;
  await runOp(path, () => GitCreateBranchAt(path, name.trim(), c.hash), `Created ${name.trim()}`);
}

export async function pushTag(path: string, name: string) {
  await runOp(path, () => GitPushTag(path, name), `Pushed ${name}`);
}

export async function createTagAt(path: string, c: GitGraphCommit) {
  const name = (
    await prompt({ title: `New tag at ${short(c)}`, placeholder: "Tag name", confirmLabel: "Create" })
  )?.trim();
  if (!name) return;
  try {
    const r = await GitCreateTag(path, name, c.hash, "");
    invalidateGit(path);
    if (!r?.ok) {
      toast.error(r?.stderr || "Could not create tag");
      return;
    }
    toast.success(`Created ${name}`, { action: { label: "Push", onClick: () => void pushTag(path, name) } });
  } catch (err) {
    toast.error(err instanceof Error ? err.message : String(err));
  }
}

export async function undoLastCommit(path: string, c: GitGraphCommit) {
  const ok = await confirm({
    title: "Undo last commit?",
    description: "Its changes stay staged.",
    confirmLabel: "Undo",
  });
  if (ok) await runOp(path, () => GitUndoLastCommit(path), "Commit undone");
}
