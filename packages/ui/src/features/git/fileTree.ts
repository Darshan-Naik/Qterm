// The changes list as a folder tree. Generic over the leaf so the review can
// build the same tree from parsed diffs.

type Pathed = { path: string };

export type FileTreeFile<T extends Pathed> = { kind: "file"; path: string; name: string; file: T };

export type FileTreeDir<T extends Pathed> = {
  kind: "dir";
  path: string;
  name: string;
  children: FileTreeNode<T>[];
  /** Every file at or below this folder, for folder-level actions. */
  files: T[];
};

export type FileTreeNode<T extends Pathed> = FileTreeFile<T> | FileTreeDir<T>;

type MutableDir<T extends Pathed> = {
  path: string;
  name: string;
  dirs: Map<string, MutableDir<T>>;
  leaves: FileTreeFile<T>[];
  files: T[];
};

function newDir<T extends Pathed>(path: string, name: string): MutableDir<T> {
  return { path, name, dirs: new Map(), leaves: [], files: [] };
}

function finalize<T extends Pathed>(dir: MutableDir<T>): FileTreeNode<T>[] {
  const dirs: FileTreeNode<T>[] = [...dir.dirs.values()]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((d) => ({ kind: "dir", path: d.path, name: d.name, children: finalize(d), files: d.files }));
  const leaves = [...dir.leaves].sort((a, b) => a.name.localeCompare(b.name));
  return [...dirs, ...leaves];
}

/** Folders first, then files, each sorted by name. */
export function buildFileTree<T extends Pathed>(files: readonly T[]): FileTreeNode<T>[] {
  const root = newDir<T>("", "");
  for (const file of files) {
    const parts = file.path.split("/").filter(Boolean);
    let cursor = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const segPath = cursor.path ? `${cursor.path}/${parts[i]}` : parts[i];
      let next = cursor.dirs.get(parts[i]);
      if (!next) {
        next = newDir<T>(segPath, parts[i]);
        cursor.dirs.set(parts[i], next);
      }
      next.files.push(file);
      cursor = next;
    }
    cursor.leaves.push({ kind: "file", path: file.path, name: parts[parts.length - 1] ?? file.path, file });
  }
  return finalize(root);
}

/** Folds single-folder chains (`src/features/git`) into one row. */
export function compactTree<T extends Pathed>(nodes: FileTreeNode<T>[]): FileTreeNode<T>[] {
  return nodes.map((node) => {
    if (node.kind === "file") return node;
    let merged = node;
    while (merged.children.length === 1 && merged.children[0].kind === "dir") {
      const only = merged.children[0];
      merged = { ...only, name: `${merged.name}/${only.name}` };
    }
    return { ...merged, children: compactTree(merged.children) };
  });
}

export type FileTreeRow<T extends Pathed> = { node: FileTreeNode<T>; depth: number };

/** Visible rows in order, skipping the insides of collapsed folders. */
export function flattenTree<T extends Pathed>(
  nodes: FileTreeNode<T>[],
  collapsed: ReadonlySet<string>,
  depth = 0,
  out: FileTreeRow<T>[] = []
): FileTreeRow<T>[] {
  for (const node of nodes) {
    out.push({ node, depth });
    if (node.kind === "dir" && !collapsed.has(node.path)) flattenTree(node.children, collapsed, depth + 1, out);
  }
  return out;
}
