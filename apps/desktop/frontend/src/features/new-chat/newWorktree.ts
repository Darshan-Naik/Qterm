import { normalizeBranchName, validBranchName } from "../git/branchName.ts";
import { readablePrompt } from "../prompt/readable.ts";
import type { NewChatKind } from "./newChatMemory.ts";

// A worktree the New tab makes on the way: its branch is named after the
// prompt until the user says otherwise.

export type NewWorktree = {
  on: boolean;
  /** The branch as typed; null follows the prompt. */
  branch: string | null;
};

export const NO_NEW_WORKTREE: NewWorktree = { on: false, branch: null };

const MAX_BRANCH_CHARS = 40;

/** Only what works in a checkout of its own, and only in a repository with something checked out. */
export function canMakeWorktree(kind: NewChatKind, git: { isRepo?: boolean; branch?: string } | null | undefined): boolean {
  return (kind === "session" || kind === "orchestrator") && !!git?.isRepo && !!git.branch;
}

/** A short branch name from the prompt's first line, cut between words. "" when it has none. */
export function branchFromPrompt(prompt: string): string {
  const line = readablePrompt(prompt)
    .split("\n")
    .map((l) => l.trim())
    .find(Boolean);
  const slug = (line ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (slug.length <= MAX_BRANCH_CHARS) return slug;
  const cut = slug.slice(0, MAX_BRANCH_CHARS);
  const dash = cut.lastIndexOf("-");
  return (dash >= 12 ? cut.slice(0, dash) : cut).replace(/-+$/, "");
}

/**
 * The branch to make on send: what was typed ("" when it can't be one), else
 * the prompt's, else a short name of its own for a prompt with no words.
 */
export function newWorktreeBranch(prompt: string, { branch }: NewWorktree, now = Date.now()): string {
  if (branch !== null) {
    const name = normalizeBranchName(branch);
    return validBranchName(name) ? name : "";
  }
  return branchFromPrompt(prompt) || `wt-${(now % 1_000_000).toString(36)}`;
}

/** What git said, in one plain line: it prints its progress and hints around the reason. */
export function worktreeError(raw: string): string {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const reason =
    lines.find((l) => /^(?:fatal|error):/i.test(l)) ??
    lines.find((l) => !/^(?:hint:|preparing worktree)/i.test(l)) ??
    "";
  const text = reason.replace(/^(?:fatal|error):\s*/i, "").replace(/\s+/g, " ").trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "Couldn't create the worktree.";
}
