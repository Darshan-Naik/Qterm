import type { PullRequestDetail, PullRequestThread } from "./types.ts";

const HUNK_TAIL_LINES = 6;

/**
 * Formats a structured brief for only the selected pull request review
 * conversations so the focused agent session can address them directly.
 */
export function formatQueuedThreadsBrief(
  pr: Pick<PullRequestDetail, "number" | "title" | "headRefName" | "baseRefName">,
  threads: readonly PullRequestThread[]
): string {
  const count = threads.length;
  const header = [
    `Address the following ${count} selected review ${count === 1 ? "conversation" : "conversations"} on PR #${pr.number} (${pr.title}, branch \`${pr.headRefName}\` -> \`${pr.baseRefName}\`):`,
  ];

  const sections = threads.map((t, index) => {
    const location = `${t.path}${t.line > 0 ? `:${t.line}` : ""}`;
    const flags: string[] = [];
    if (t.outdated) flags.push("outdated");
    if (t.resolved) flags.push("resolved");
    const suffix = flags.length ? ` (${flags.join(", ")})` : "";
    const lines: string[] = [`### ${index + 1}. \`${location}\`${suffix}`];

    if (t.diffHunk?.trim()) {
      const tail = t.diffHunk.trimEnd().split("\n").slice(-HUNK_TAIL_LINES).join("\n");
      lines.push("```diff", tail, "```");
    }

    for (const c of t.comments) {
      const body = (c.body || "").trim();
      if (!body) continue;
      lines.push(`**${c.author || "Reviewer"}**: ${body}`);
    }

    return lines.join("\n");
  });

  return `${header.join("\n")}\n\n${sections.join("\n\n")}`;
}
