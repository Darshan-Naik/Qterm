/** What an agent is asked when it opens the pull request instead of the form. */
export function createPullRequestBrief(pr: {
  cwd: string;
  branch: string;
  base: string;
  draft: boolean;
  title?: string;
  body?: string;
}): string {
  const facts = [
    `- Folder: ${pr.cwd}`,
    `- Branch: ${pr.branch}`,
    `- Base branch: ${pr.base}`,
    pr.title?.trim() ? `- Title: ${pr.title.trim()}` : "",
  ].filter(Boolean);
  const steps = [
    pr.branch === pr.base
      ? `Create a new branch for these changes, named after what they do.`
      : "",
    "Commit what is uncommitted, following the repo's commit conventions. Let its hooks run; never skip them.",
    "Push the branch and set its upstream. Never force-push, and never push to the base branch.",
    `Open a ${pr.draft ? "draft " : ""}pull request into ${pr.base} with \`gh pr create\`. Use the repo's template when it has one. Say what changed, why, and how it was tested.`,
    "Reply with its link.",
  ].filter(Boolean);
  return [
    "Create a pull request.",
    "",
    ...facts,
    ...(pr.body?.trim() ? ["", "Description to start from:", "", pr.body.trim()] : []),
    "",
    ...steps.map((step, i) => `${i + 1}. ${step}`),
    "",
    "If a hook or the push fails, stop and say what failed instead of working around it.",
  ].join("\n");
}
