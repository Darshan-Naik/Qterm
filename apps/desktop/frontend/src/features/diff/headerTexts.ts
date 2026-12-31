import type { DiffFile } from "./parseDiff.ts";

/** What the bar over a file's diff says, in its order: the name, then where it is or was. */
export function headerTexts({ path, oldPath }: Pick<DiffFile, "path" | "oldPath">): [name: string, place: string] {
  const slash = path.lastIndexOf("/");
  return [path.slice(slash + 1), oldPath ? `from ${oldPath}` : path.slice(0, Math.max(0, slash))];
}
