// What a place in a file belongs to, for the trail above the editor: the
// function in the class, the heading under the heading.

export type OutlineKind =
  | "function"
  | "method"
  | "class"
  | "interface"
  | "type"
  | "enum"
  | "const"
  | "property"
  | "heading";

export type OutlineNode = {
  name: string;
  kind: OutlineKind;
  /** 1-based, the last line included. */
  line: number;
  column: number;
  endLine: number;
  children: OutlineNode[];
};

/** From the outermost in, each with those beside it. */
export type OutlineStep = { node: OutlineNode; siblings: OutlineNode[] };

export function outlineAt(nodes: OutlineNode[], line: number): OutlineStep[] {
  // The smallest that holds the line.
  let node: OutlineNode | null = null;
  for (const n of nodes) {
    if (n.line > line || line > n.endLine) continue;
    if (!node || n.endLine - n.line < node.endLine - node.line) node = n;
  }
  return node ? [{ node, siblings: nodes }, ...outlineAt(node.children, line)] : [];
}

/** Headings, each holding what is under it until one as high or higher. */
export function markdownOutline(text: string): OutlineNode[] {
  const lines = text.split("\n");
  const roots: OutlineNode[] = [];
  const open: { level: number; node: OutlineNode }[] = [];
  let fence: string | null = null;
  lines.forEach((raw, index) => {
    const mark = /^\s{0,3}(```+|~~~+)/.exec(raw)?.[1];
    if (mark && (fence === null || mark.startsWith(fence))) {
      fence = fence === null ? mark : null;
      return;
    }
    const heading = fence === null ? /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(raw) : null;
    if (!heading) return;
    const level = heading[1].length;
    while (open.length > 0 && open[open.length - 1].level >= level) open.pop()!.node.endLine = index;
    const node: OutlineNode = {
      name: heading[2].replace(/[*_`]/g, ""),
      kind: "heading",
      line: index + 1,
      column: 1,
      endLine: lines.length,
      children: [],
    };
    (open[open.length - 1]?.node.children ?? roots).push(node);
    open.push({ level, node });
  });
  return roots;
}

/**
 * Where no language server answers: what reading the text for declarations
 * finds, which knows where each starts. One is taken to last until the next.
 */
export function flatOutline(
  symbols: readonly { name: string; kind: string; line: number; col: number }[],
  lineCount: number,
): OutlineNode[] {
  const own = [...symbols].sort((a, b) => a.line - b.line);
  return own.map((s, i) => ({
    name: s.name,
    kind: s.kind as OutlineKind,
    line: s.line,
    column: s.col,
    endLine: Math.max(s.line, (own[i + 1]?.line ?? lineCount + 1) - 1),
    children: [],
  }));
}
