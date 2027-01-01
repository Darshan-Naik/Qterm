import type { SearchMatch } from "@/features/files/types";

export type SearchViewMode = "list" | "tree";

export type SearchTreeFolder<T = SearchMatch> = {
  kind: "folder";
  path: string;
  label: string;
  children: SearchTreeNode<T>[];
};

export type SearchTreeFile<T = SearchMatch> = {
  kind: "file";
  path: string;
  label: string;
  matches: { match: T; matchIndex: number }[];
};

export type SearchTreeNode<T = SearchMatch> = SearchTreeFolder<T> | SearchTreeFile<T>;

export type SearchFlatRow =
  | { kind: "folder"; path: string; label: string; depth: number; count: number; collapsed: boolean }
  | { kind: "file"; path: string; label: string; depth: number; count: number; collapsed: boolean }
  | { kind: "match"; path: string; line: number; match: SearchMatch; matchIndex: number; depth: number };

export type PathTreeRow<T> =
  | { kind: "folder"; path: string; label: string; depth: number; count: number; collapsed: boolean }
  | { kind: "file"; path: string; label: string; depth: number; item: T };

type FolderAcc<T> = {
  kind: "folderAcc";
  childrenByName: Map<string, FolderAcc<T> | FileAcc<T>>;
};

type FileAcc<T> = {
  kind: "fileAcc";
  matches: { match: T; matchIndex: number }[];
};

function newFolderAcc<T>(): FolderAcc<T> {
  return { kind: "folderAcc", childrenByName: new Map() };
}

function accumulate<T extends { path: string }>(matches: readonly T[]): FolderAcc<T> {
  const root = newFolderAcc<T>();
  matches.forEach((m, i) => {
    const parts = m.path.split("/").filter((p) => p.length > 0);
    if (parts.length === 0) return;
    let cursor = root;
    for (let j = 0; j < parts.length - 1; j++) {
      const seg = parts[j];
      let next = cursor.childrenByName.get(seg);
      if (!next || next.kind !== "folderAcc") {
        next = newFolderAcc<T>();
        cursor.childrenByName.set(seg, next);
      }
      cursor = next;
    }
    const fileName = parts[parts.length - 1];
    let file = cursor.childrenByName.get(fileName);
    if (!file || file.kind !== "fileAcc") {
      file = { kind: "fileAcc", matches: [] };
      cursor.childrenByName.set(fileName, file);
    }
    file.matches.push({ match: m, matchIndex: i });
  });
  return root;
}

function materialize<T>(acc: FolderAcc<T>, parentPath: string): SearchTreeNode<T>[] {
  const entries: SearchTreeNode<T>[] = [];
  const sorted = [...acc.childrenByName.entries()].sort((a, b) => {
    const aIsFolder = a[1].kind === "folderAcc";
    const bIsFolder = b[1].kind === "folderAcc";
    if (aIsFolder !== bIsFolder) return aIsFolder ? -1 : 1;
    return a[0].localeCompare(b[0]);
  });
  for (const [name, child] of sorted) {
    const childPath = parentPath ? `${parentPath}/${name}` : name;
    if (child.kind === "fileAcc") {
      entries.push({ kind: "file", path: childPath, label: name, matches: child.matches });
    } else {
      let label = name;
      let path = childPath;
      let inner = child;
      while (
        inner.childrenByName.size === 1 &&
        [...inner.childrenByName.values()][0].kind === "folderAcc"
      ) {
        const [onlyName, onlyChild] = [...inner.childrenByName.entries()][0];
        label = `${label}/${onlyName}`;
        path = `${path}/${onlyName}`;
        inner = onlyChild as FolderAcc<T>;
      }
      entries.push({ kind: "folder", path, label, children: materialize(inner, path) });
    }
  }
  return entries;
}

/** Build a folder-compacted tree from path-bearing search matches. */
export function buildSearchTree<T extends { path: string } = SearchMatch>(
  matches: readonly T[],
): SearchTreeNode<T>[] {
  return materialize(accumulate(matches), "");
}

function countMatches<T>(node: SearchTreeNode<T>): number {
  if (node.kind === "file") return node.matches.length;
  let n = 0;
  for (const c of node.children) n += countMatches(c);
  return n;
}

/** Flatten a text-search tree into rows respecting collapsed folders and files. */
export function flattenSearchTree(
  nodes: readonly SearchTreeNode<SearchMatch>[],
  collapsed: ReadonlySet<string>,
  depth = 0,
): SearchFlatRow[] {
  const out: SearchFlatRow[] = [];
  for (const node of nodes) {
    if (node.kind === "folder") {
      const isCollapsed = collapsed.has(node.path);
      out.push({
        kind: "folder",
        path: node.path,
        label: node.label,
        depth,
        count: countMatches(node),
        collapsed: isCollapsed,
      });
      if (!isCollapsed) {
        out.push(...flattenSearchTree(node.children, collapsed, depth + 1));
      }
    } else {
      const isCollapsed = collapsed.has(node.path);
      out.push({
        kind: "file",
        path: node.path,
        label: node.label,
        depth,
        count: node.matches.length,
        collapsed: isCollapsed,
      });
      if (!isCollapsed) {
        for (const row of node.matches) {
          out.push({
            kind: "match",
            path: node.path,
            line: row.match.line,
            match: row.match,
            matchIndex: row.matchIndex,
            depth: depth + 1,
          });
        }
      }
    }
  }
  return out;
}

/** Flatten a file-path tree (folders + file leaf rows, no line children). */
export function flattenPathTree<T extends { path: string }>(
  nodes: readonly SearchTreeNode<T>[],
  isCollapsed: (path: string) => boolean,
  depth = 0,
): PathTreeRow<T>[] {
  const out: PathTreeRow<T>[] = [];
  for (const node of nodes) {
    if (node.kind === "folder") {
      const collapsed = isCollapsed(node.path);
      out.push({
        kind: "folder",
        path: node.path,
        label: node.label,
        depth,
        count: countMatches(node),
        collapsed,
      });
      if (!collapsed) out.push(...flattenPathTree(node.children, isCollapsed, depth + 1));
    } else {
      for (const { match } of node.matches) {
        out.push({ kind: "file", path: node.path, label: node.label, depth, item: match });
      }
    }
  }
  return out;
}
