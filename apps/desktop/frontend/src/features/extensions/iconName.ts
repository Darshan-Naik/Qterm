/** "git-pull-request", "git_pull_request" and "gitPullRequest" all name GitPullRequest. */
export function iconComponentName(name: string): string {
  return name
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join("");
}
