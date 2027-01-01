import type { GitFile } from "./types";

const plural = (n: number) => `${n} new ${n === 1 ? "file" : "files"}`;

/** What to ask before throwing changes away: files git has no copy of are deleted, not restored. */
export function discardPrompt(
  files: Pick<GitFile, "code">[],
  fromStaged: boolean,
  what: string,
): { title: string; description: string; confirmLabel: string } {
  const gone = files.filter((f) => f.code === "??" || (fromStaged && f.code.startsWith("A"))).length;
  if (gone > 0 && gone === files.length) {
    return { title: `Delete ${what}?`, description: "This cannot be undone.", confirmLabel: "Delete" };
  }
  return {
    title: `Discard changes to ${what}?`,
    description: gone > 0 ? `${plural(gone)} will be deleted. This cannot be undone.` : "This cannot be undone.",
    confirmLabel: "Discard",
  };
}
