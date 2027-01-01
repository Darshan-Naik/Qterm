/** How a path is shown. `shown` is never empty. */
export type ApprovalPath = {
  text: string;
  shown: string;
  /** It is the folder the session works in. */
  isFolder?: boolean;
};

const trimEnd = (path: string) => (path.length > 1 ? path.replace(/\/+$/, "") : path);

// macOS resolves /tmp, /var and /etc through /private: both are the folder.
function rootsOf(folder: string): string[] {
  const root = trimEnd(folder);
  if (!root || root === "/") return [];
  return root.startsWith("/private/") ? [root, root.slice("/private".length)] : [`/private${root}`, root];
}

/** A path told from the session's folder when inside it, from the user's own as ~ otherwise. */
export function approvalPath(text: string, folder = "", home = ""): ApprovalPath {
  if (!text.trim()) return { text, shown: JSON.stringify(text) };
  const clean = trimEnd(text);
  for (const root of rootsOf(folder)) {
    if (clean === root) return { text, shown: root.split("/").pop() || root, isFolder: true };
    if (text.startsWith(`${root}/`)) return { text, shown: text.slice(root.length + 1) };
  }
  const mine = trimEnd(home);
  if (mine && mine !== "/") {
    if (clean === mine) return { text, shown: "~" };
    if (text.startsWith(`${mine}/`)) return { text, shown: `~${text.slice(mine.length)}` };
  }
  return { text, shown: text };
}
