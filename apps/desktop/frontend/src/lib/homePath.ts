/** A path as it is said to its owner: "~/code/shop" rather than the whole of it. */
export function homeRelative(path: string): string {
  return path.replace(/^\/(?:Users|home)\/[^/]+(?=\/|$)/, "~");
}
