/**
 * Lightweight SVG Mermaid renderer supporting flowchart/graph (TD/TB/BT/LR/RL),
 * sequenceDiagram, stateDiagram(-v2), classDiagram, and erDiagram.
 */

type Direction = "TD" | "BT" | "LR" | "RL";

type FlowShape = "rect" | "rounded" | "stadium" | "diamond" | "circle" | "cylinder" | "subroutine";

type FlowNode = {
  id: string;
  label: string;
  shape: FlowShape;
};

type FlowEdge = {
  from: string;
  to: string;
  label?: string;
  dashed: boolean;
  arrow: boolean;
  thick?: boolean;
};

type LayoutNode = {
  id: string;
  width: number;
  height: number;
};

type NodeBox = {
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
  layer: number;
};

type LayoutResult = {
  positions: Map<string, NodeBox>;
  width: number;
  height: number;
};

export function renderMermaidSvg(source: string, markerId = "qterm-arrow"): string | null {
  const text = source.trim();
  if (!text) return null;

  const lines = text
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("%%"));

  if (lines.length === 0) return null;
  const first = lines[0].toLowerCase();

  if (first.startsWith("sequencediagram")) {
    return renderSequence(lines.slice(1), markerId);
  }
  if (first.startsWith("statediagram")) {
    return renderState(lines.slice(1), markerId);
  }
  if (first.startsWith("classdiagram")) {
    return renderClass(lines.slice(1), markerId);
  }
  if (first.startsWith("erdiagram")) {
    return renderEr(lines.slice(1), markerId);
  }
  if (
    first.startsWith("flowchart") ||
    first.startsWith("graph") ||
    text.includes("-->") ||
    text.includes("-.->") ||
    text.includes("---")
  ) {
    return renderFlow(lines, markerId);
  }
  return null;
}

// ── Shared Topological Layered DAG Layout ──────────────────────────────────

function layoutLayeredGraph(
  nodes: LayoutNode[],
  edges: ReadonlyArray<{ from: string; to: string }>,
  direction: Direction,
  opts?: { layerGap?: number; nodeGap?: number; padding?: number }
): LayoutResult {
  const layerGap = opts?.layerGap ?? 56;
  const nodeGap = opts?.nodeGap ?? 32;
  const padding = opts?.padding ?? 24;

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const orderIndex = new Map(nodes.map((n, i) => [n.id, i]));
  const adj = new Map<string, string[]>();
  const preds = new Map<string, string[]>();
  const inDegree = new Map<string, number>();

  for (const n of nodes) {
    adj.set(n.id, []);
    preds.set(n.id, []);
    inDegree.set(n.id, 0);
  }

  for (const e of edges) {
    if (e.from === e.to) continue;
    if (!nodeMap.has(e.from) || !nodeMap.has(e.to)) continue;
    adj.get(e.from)!.push(e.to);
    preds.get(e.to)!.push(e.from);
    inDegree.set(e.to, (inDegree.get(e.to) ?? 0) + 1);
  }

  // Kahn's topological sort for longest-path layer assignment.
  const layer = new Map<string, number>();
  const visited = new Set<string>();
  const queue: string[] = [];

  for (const n of nodes) {
    if ((inDegree.get(n.id) ?? 0) === 0) {
      queue.push(n.id);
      layer.set(n.id, 0);
    }
  }

  let head = 0;
  while (head < queue.length) {
    const u = queue[head++];
    visited.add(u);
    const uLayer = layer.get(u) ?? 0;
    for (const v of adj.get(u) ?? []) {
      layer.set(v, Math.max(layer.get(v) ?? 0, uLayer + 1));
      const deg = (inDegree.get(v) ?? 1) - 1;
      inDegree.set(v, deg);
      if (deg === 0) queue.push(v);
    }
  }

  // Fallback BFS for cycles so cyclic graphs still get deterministic layers.
  while (visited.size < nodes.length) {
    let seed: string | null = null;
    let seedLayer = 0;
    for (const n of nodes) {
      if (visited.has(n.id)) continue;
      const visitedPreds = (preds.get(n.id) ?? []).filter((p) => visited.has(p));
      if (visitedPreds.length > 0) {
        seed = n.id;
        seedLayer = Math.max(...visitedPreds.map((p) => (layer.get(p) ?? 0) + 1));
        break;
      }
      if (!seed) {
        seed = n.id;
        seedLayer = layer.get(n.id) ?? 0;
      }
    }
    if (!seed) break;
    const bfs: string[] = [seed];
    visited.add(seed);
    layer.set(seed, seedLayer);
    for (let i = 0; i < bfs.length; i++) {
      const u = bfs[i];
      const uL = layer.get(u) ?? 0;
      for (const v of adj.get(u) ?? []) {
        if (visited.has(v)) continue;
        visited.add(v);
        layer.set(v, Math.max(layer.get(v) ?? 0, uL + 1));
        bfs.push(v);
      }
    }
  }

  const maxLayer = Math.max(0, ...[...layer.values()]);
  const buckets: LayoutNode[][] = Array.from({ length: maxLayer + 1 }, () => []);
  for (const n of nodes) {
    buckets[layer.get(n.id) ?? 0].push(n);
  }

  // Light barycenter ordering to reduce edge crossings between consecutive layers.
  const rankInLayer = new Map<string, number>();
  buckets[0].forEach((n, idx) => rankInLayer.set(n.id, idx));
  for (let l = 1; l < buckets.length; l++) {
    buckets[l].sort((a, b) => {
      const bary = (id: string) => {
        const ps = (preds.get(id) ?? []).filter((p) => (layer.get(p) ?? 0) < l);
        if (ps.length === 0) return orderIndex.get(id) ?? 0;
        const sum = ps.reduce((acc, p) => acc + (rankInLayer.get(p) ?? 0), 0);
        return sum / ps.length;
      };
      const diff = bary(a.id) - bary(b.id);
      return Math.abs(diff) > 1e-6 ? diff : (orderIndex.get(a.id) ?? 0) - (orderIndex.get(b.id) ?? 0);
    });
    buckets[l].forEach((n, idx) => rankInLayer.set(n.id, idx));
  }

  const horizontal = direction === "LR" || direction === "RL";
  const reversed = direction === "BT" || direction === "RL";
  const orderedLayers = reversed ? [...buckets].reverse() : buckets;

  const positions = new Map<string, NodeBox>();

  if (!horizontal) {
    const layerWidths = orderedLayers.map((b) =>
      b.reduce((sum, n) => sum + n.width, 0) + Math.max(0, b.length - 1) * nodeGap
    );
    const layerHeights = orderedLayers.map((b) => Math.max(36, ...b.map((n) => n.height)));
    const contentW = Math.max(120, ...layerWidths);
    const totalW = contentW + padding * 2;
    let curY = padding;

    orderedLayers.forEach((b, li) => {
      const rowH = layerHeights[li];
      const rowW = layerWidths[li];
      let curX = padding + (contentW - rowW) / 2;
      for (const n of b) {
        const y = curY + (rowH - n.height) / 2;
        positions.set(n.id, {
          x: curX,
          y,
          w: n.width,
          h: n.height,
          cx: curX + n.width / 2,
          cy: y + n.height / 2,
          layer: layer.get(n.id) ?? 0,
        });
        curX += n.width + nodeGap;
      }
      curY += rowH + layerGap;
    });

    const totalH = Math.max(padding * 2 + 40, curY - layerGap + padding);
    return { positions, width: Math.ceil(totalW), height: Math.ceil(totalH) };
  }

  const layerHeights = orderedLayers.map((b) =>
    b.reduce((sum, n) => sum + n.height, 0) + Math.max(0, b.length - 1) * nodeGap
  );
  const layerWidths = orderedLayers.map((b) => Math.max(80, ...b.map((n) => n.width)));
  const contentH = Math.max(80, ...layerHeights);
  const totalH = contentH + padding * 2;
  let curX = padding;

  orderedLayers.forEach((b, li) => {
    const colW = layerWidths[li];
    const colH = layerHeights[li];
    let curY = padding + (contentH - colH) / 2;
    for (const n of b) {
      const x = curX + (colW - n.width) / 2;
      positions.set(n.id, {
        x,
        y: curY,
        w: n.width,
        h: n.height,
        cx: x + n.width / 2,
        cy: curY + n.height / 2,
        layer: layer.get(n.id) ?? 0,
      });
      curY += n.height + nodeGap;
    }
    curX += colW + layerGap;
  });

  const totalW = Math.max(padding * 2 + 120, curX - layerGap + padding);
  return { positions, width: Math.ceil(totalW), height: Math.ceil(totalH) };
}

function renderCurvedEdge(opts: {
  a: NodeBox;
  b: NodeBox;
  direction: Direction;
  label?: string;
  dashed?: boolean;
  arrow?: boolean;
  thick?: boolean;
  markerId: string;
}): string {
  const { a, b, direction, label, dashed, arrow = true, thick, markerId } = opts;
  const horizontal = direction === "LR" || direction === "RL";
  const strokeDash = dashed ? ' stroke-dasharray="5 4"' : "";
  const strokeWidth = thick ? 2 : 1.35;
  const markerAttr = arrow ? ` marker-end="url(#${escapeXml(markerId)})"` : "";

  let d: string;
  let midX: number;
  let midY: number;

  if (a === b) {
    // Self-loop on right edge of node
    const x0 = a.x + a.w;
    const y0 = a.cy - 6;
    const x1 = a.x + a.w;
    const y1 = a.cy + 6;
    const loop = 28;
    d = `M ${r1(x0)} ${r1(y0)} C ${r1(x0 + loop)} ${r1(y0 - loop)} ${r1(x1 + loop)} ${r1(y1 + loop)} ${r1(x1)} ${r1(y1)}`;
    midX = x0 + loop + 4;
    midY = a.cy;
  } else if (!horizontal) {
    const forward = b.cy >= a.cy;
    const x1 = a.cx;
    const y1 = forward ? a.y + a.h : a.y;
    const x2 = b.cx;
    const y2 = forward ? b.y : b.y + b.h;
    const dy = Math.max(24, Math.abs(y2 - y1) * 0.45);
    const sameColBack = !forward && Math.abs(x1 - x2) < 24;
    const bowX = sameColBack ? Math.max(a.w, b.w) * 0.65 + 24 : 0;
    const cx1 = x1 + bowX;
    const cy1 = forward ? y1 + dy : y1 - dy;
    const cx2 = x2 + bowX;
    const cy2 = forward ? y2 - dy : y2 + dy;
    d = `M ${r1(x1)} ${r1(y1)} C ${r1(cx1)} ${r1(cy1)} ${r1(cx2)} ${r1(cy2)} ${r1(x2)} ${r1(y2)}`;
    midX = 0.125 * x1 + 0.375 * cx1 + 0.375 * cx2 + 0.125 * x2;
    midY = 0.125 * y1 + 0.375 * cy1 + 0.375 * cy2 + 0.125 * y2;
  } else {
    const forward = b.cx >= a.cx;
    const x1 = forward ? a.x + a.w : a.x;
    const y1 = a.cy;
    const x2 = forward ? b.x : b.x + b.w;
    const y2 = b.cy;
    const dx = Math.max(24, Math.abs(x2 - x1) * 0.45);
    const sameRowBack = !forward && Math.abs(y1 - y2) < 24;
    const bowY = sameRowBack ? Math.max(a.h, b.h) * 0.65 + 22 : 0;
    const cx1 = forward ? x1 + dx : x1 - dx;
    const cy1 = y1 - bowY;
    const cx2 = forward ? x2 - dx : x2 + dx;
    const cy2 = y2 - bowY;
    d = `M ${r1(x1)} ${r1(y1)} C ${r1(cx1)} ${r1(cy1)} ${r1(cx2)} ${r1(cy2)} ${r1(x2)} ${r1(y2)}`;
    midX = 0.125 * x1 + 0.375 * cx1 + 0.375 * cx2 + 0.125 * x2;
    midY = 0.125 * y1 + 0.375 * cy1 + 0.375 * cy2 + 0.125 * y2;
  }

  const labelSvg = label ? renderEdgeLabelPill(midX, midY, label) : "";
  return `<path d="${d}" fill="none" stroke="currentColor" stroke-opacity="0.48" stroke-width="${strokeWidth}"${strokeDash}${markerAttr}/>${labelSvg}`;
}

function renderEdgeLabelPill(x: number, y: number, raw: string): string {
  const text = truncateLabel(raw, 26);
  const w = Math.max(22, text.length * 6.2 + 12);
  const h = 18;
  return `<g>
  <rect x="${r1(x - w / 2)}" y="${r1(y - h / 2)}" width="${r1(w)}" height="${h}" rx="4" fill="var(--card, #18181b)" stroke="currentColor" stroke-opacity="0.18"/>
  <text x="${r1(x)}" y="${r1(y + 3.5)}" text-anchor="middle" font-size="10" fill="currentColor" fill-opacity="0.82">${escapeXml(text)}</text>
</g>`;
}

// ── Flowchart / Graph ──────────────────────────────────────────────────────

function parseNodeToken(raw: string): { id: string; label?: string; shape?: FlowShape } | null {
  const s = raw.trim();
  if (!s) return null;

  // Ordered from most-specific delimiter pair to least-specific.
  const patterns: Array<[RegExp, FlowShape]> = [
    [/^([A-Za-z0-9_.-]+)\(\[([^\]]+)\]\)$/, "stadium"],
    [/^([A-Za-z0-9_.-]+)\[\[([^\]]+)\]\]$/, "subroutine"],
    [/^([A-Za-z0-9_.-]+)\[\(([^)]+)\)\]$/, "cylinder"],
    [/^([A-Za-z0-9_.-]+)\(\(([^)]+)\)\)$/, "circle"],
    [/^([A-Za-z0-9_.-]+)\{\{([^}]+)\}\}$/, "diamond"],
    [/^([A-Za-z0-9_.-]+)\{([^}]+)\}$/, "diamond"],
    [/^([A-Za-z0-9_.-]+)\(([^)]+)\)$/, "rounded"],
    [/^([A-Za-z0-9_.-]+)\[([^\]]+)\]$/, "rect"],
    [/^([A-Za-z0-9_.-]+)$/, "rect"],
  ];

  for (const [re, shape] of patterns) {
    const m = re.exec(s);
    if (m) {
      const label = m[2] ? cleanLabel(m[2]) : undefined;
      return { id: m[1], label, shape: m[2] ? shape : undefined };
    }
  }
  return null;
}

const FLOW_OP_RE =
  /\s*(?:(--)\s+([^-\n]+?)\s+(-->|---)|(-\.)\s+([^.\n]+?)\s+(\.->|\.-)|(==)\s+([^=\n]+?)\s+(==>|===)|(-+\.->|-\.->|-\.-|==>|<-->|-->|---|===))\s*(?:\|([^|]+)\|)?\s*/;

function renderFlow(lines: string[], markerId: string): string | null {
  let direction: Direction = "TD";
  const nodes = new Map<string, FlowNode>();
  const edges: FlowEdge[] = [];

  for (const rawLine of lines) {
    const header = /^(?:flowchart|graph)\s+(TD|TB|BT|LR|RL)\b/i.exec(rawLine);
    if (header) {
      const dir = header[1].toUpperCase();
      direction = dir === "TB" ? "TD" : (dir as Direction);
      continue;
    }
    if (/^(?:flowchart|graph)\b/i.test(rawLine)) continue;
    if (/^(?:subgraph|end|classDef|class|style|linkStyle|click)\b/i.test(rawLine)) continue;

    const statements = rawLine.split(";").map((s) => s.trim()).filter(Boolean);
    for (const stmt of statements) {
      // Split chained edges: A --> B -->|yes| C
      let remaining = stmt;
      let prevToken: ReturnType<typeof parseNodeToken> = null;

      while (remaining) {
        const m = FLOW_OP_RE.exec(remaining);
        if (!m) {
          const single = parseNodeToken(remaining);
          if (single) {
            ensureFlowNode(nodes, single);
            if (prevToken) {
              // Shouldn't happen without operator
            }
          }
          break;
        }

        const leftStr = remaining.slice(0, m.index).trim();
        const leftNode = leftStr ? parseNodeToken(leftStr) : prevToken;
        if (!leftNode) break;
        ensureFlowNode(nodes, leftNode);

        // Determine operator + label
        let op = m[10] || "";
        let label = m[11]?.trim();
        if (m[1]) {
          op = m[3];
          label = m[2].trim();
        } else if (m[4]) {
          op = m[6];
          label = m[5].trim();
        } else if (m[7]) {
          op = m[9];
          label = m[8].trim();
        }

        const afterOp = remaining.slice(m.index + m[0].length).trim();
        // Find where the next operator starts (for chained edges)
        const nextOp = FLOW_OP_RE.exec(afterOp);
        const rightStr = nextOp ? afterOp.slice(0, nextOp.index).trim() : afterOp;
        const rightNode = parseNodeToken(rightStr);
        if (!rightNode) break;
        ensureFlowNode(nodes, rightNode);

        const dashed = op.includes(".");
        const arrow = op.includes(">");
        const thick = op.includes("=");
        edges.push({
          from: leftNode.id,
          to: rightNode.id,
          label: label ? cleanLabel(label) : undefined,
          dashed,
          arrow,
          thick,
        });

        prevToken = rightNode;
        remaining = nextOp ? afterOp.slice(nextOp.index) : "";
      }
    }
  }

  if (nodes.size === 0) return null;

  const list = [...nodes.values()];
  const layoutNodes: LayoutNode[] = list.map((n) => {
    const labelLen = Math.min(24, n.label.length);
    if (n.shape === "diamond") {
      const w = Math.min(186, Math.max(96, labelLen * 7.4 + 44));
      const h = Math.min(82, Math.max(52, Math.round(w * 0.48)));
      return { id: n.id, width: w, height: h };
    }
    if (n.shape === "circle") {
      const d = Math.min(92, Math.max(52, labelLen * 7 + 24));
      return { id: n.id, width: d, height: d };
    }
    const w = Math.min(200, Math.max(96, labelLen * 7.2 + 30));
    const h = n.shape === "cylinder" ? 46 : 38;
    return { id: n.id, width: w, height: h };
  });

  const { positions, width, height } = layoutLayeredGraph(layoutNodes, edges, direction, {
    layerGap: 58,
    nodeGap: 30,
    padding: 26,
  });

  const edgeSvg = edges
    .map((e) => {
      const a = positions.get(e.from);
      const b = positions.get(e.to);
      if (!a || !b) return "";
      return renderCurvedEdge({
        a,
        b,
        direction,
        label: e.label,
        dashed: e.dashed,
        arrow: e.arrow,
        thick: e.thick,
        markerId,
      });
    })
    .join("\n");

  const nodeSvg = list
    .map((n) => renderFlowNode(n, positions.get(n.id)!))
    .join("\n");

  return wrapSvg(width, height, markerId, "Flowchart diagram", `${edgeSvg}\n${nodeSvg}`);
}

function renderFlowNode(node: FlowNode, box: NodeBox): string {
  const label = escapeXml(truncateLabel(node.label, 24));
  const { x, y, w, h, cx, cy } = box;
  const fill = 'fill="currentColor" fill-opacity="0.06" stroke="currentColor" stroke-opacity="0.34" stroke-width="1.2"';

  let shapeSvg: string;
  switch (node.shape) {
    case "diamond":
      shapeSvg = `<polygon points="${r1(cx)},${r1(y)} ${r1(x + w)},${r1(cy)} ${r1(cx)},${r1(y + h)} ${r1(x)},${r1(cy)}" ${fill}/>`;
      break;
    case "stadium":
      shapeSvg = `<rect x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${r1(h)}" rx="${r1(h / 2)}" ry="${r1(h / 2)}" ${fill}/>`;
      break;
    case "rounded":
      shapeSvg = `<rect x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${r1(h)}" rx="12" ${fill}/>`;
      break;
    case "circle":
      shapeSvg = `<ellipse cx="${r1(cx)}" cy="${r1(cy)}" rx="${r1(w / 2)}" ry="${r1(h / 2)}" ${fill}/>`;
      break;
    case "subroutine":
      shapeSvg =
        `<rect x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${r1(h)}" rx="4" ${fill}/>` +
        `<line x1="${r1(x + 8)}" y1="${r1(y)}" x2="${r1(x + 8)}" y2="${r1(y + h)}" stroke="currentColor" stroke-opacity="0.28"/>` +
        `<line x1="${r1(x + w - 8)}" y1="${r1(y)}" x2="${r1(x + w - 8)}" y2="${r1(y + h)}" stroke="currentColor" stroke-opacity="0.28"/>`;
      break;
    case "cylinder": {
      const ry = 6;
      shapeSvg =
        `<path d="M ${r1(x)} ${r1(y + ry)} V ${r1(y + h - ry)} A ${r1(w / 2)} ${ry} 0 0 0 ${r1(x + w)} ${r1(y + h - ry)} V ${r1(y + ry)}" ${fill}/>` +
        `<ellipse cx="${r1(cx)}" cy="${r1(y + ry)}" rx="${r1(w / 2)}" ry="${ry}" fill="currentColor" fill-opacity="0.09" stroke="currentColor" stroke-opacity="0.34" stroke-width="1.2"/>`;
      break;
    }
    default:
      shapeSvg = `<rect x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${r1(h)}" rx="6" ${fill}/>`;
  }

  return `<g>
  ${shapeSvg}
  <text x="${r1(cx)}" y="${r1(cy + 4)}" text-anchor="middle" font-size="11.5" fill="currentColor">${label}</text>
</g>`;
}

function ensureFlowNode(
  map: Map<string, FlowNode>,
  parsed: { id: string; label?: string; shape?: FlowShape }
) {
  const existing = map.get(parsed.id);
  if (existing) {
    if (parsed.label) existing.label = parsed.label;
    if (parsed.shape) existing.shape = parsed.shape;
    return;
  }
  map.set(parsed.id, {
    id: parsed.id,
    label: parsed.label || parsed.id,
    shape: parsed.shape || "rect",
  });
}

// ── Sequence Diagram ───────────────────────────────────────────────────────

type SeqEvent =
  | { kind: "msg"; from: string; to: string; text: string; dashed: boolean }
  | { kind: "note"; pos: "left" | "right" | "over"; actors: string[]; text: string };

function renderSequence(lines: string[], markerId: string): string | null {
  const actors: Array<{ id: string; label: string }> = [];
  const actorMap = new Map<string, { id: string; label: string }>();
  const events: SeqEvent[] = [];

  const ensureActor = (id: string, label?: string) => {
    const existing = actorMap.get(id);
    if (existing) {
      if (label) existing.label = label;
      return;
    }
    const entry = { id, label: label || id };
    actorMap.set(id, entry);
    actors.push(entry);
  };

  for (const line of lines) {
    if (/^(?:autonumber|activate|deactivate|loop|alt|else|opt|par|and|end|rect|critical|break)\b/i.test(line)) {
      continue;
    }

    const part = /^(?:participant|actor)\s+([A-Za-z0-9_.-]+)(?:\s+as\s+(.+))?$/i.exec(line);
    if (part) {
      ensureActor(part[1], part[2] ? cleanLabel(part[2]) : undefined);
      continue;
    }

    const note = /^Note\s+(left of|right of|over)\s+([^:]+):\s*(.+)$/i.exec(line);
    if (note) {
      const posRaw = note[1].toLowerCase();
      const pos: "left" | "right" | "over" = posRaw.startsWith("left")
        ? "left"
        : posRaw.startsWith("right")
          ? "right"
          : "over";
      const ids = note[2]
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      for (const id of ids) ensureActor(id);
      if (ids.length > 0) {
        events.push({ kind: "note", pos, actors: ids, text: cleanLabel(note[3]) });
      }
      continue;
    }

    const msg = /^([A-Za-z0-9_.-]+)\s*(-->>|->>|-->|->|--x|-x|--\)|-\))[+-]?\s*([A-Za-z0-9_.-]+)\s*:\s*(.*)$/.exec(
      line
    );
    if (msg) {
      ensureActor(msg[1]);
      ensureActor(msg[3]);
      events.push({
        kind: "msg",
        from: msg[1],
        to: msg[3],
        dashed: msg[2].startsWith("--"),
        text: cleanLabel(msg[4]),
      });
    }
  }

  if (actors.length === 0) return null;

  const boxW = Math.min(144, Math.max(88, Math.max(...actors.map((a) => a.label.length * 7 + 22))));
  const gap = boxW + 64;
  const padX = 28;
  const topY = 16;
  const headerH = 30;
  const rowH = 42;
  const bodyTop = topY + headerH + 26;
  const bodyHeight = Math.max(40, events.length * rowH);
  const bottomBoxY = bodyTop + bodyHeight + 12;
  const width = Math.max(220, padX * 2 + (actors.length - 1) * gap + boxW);
  const height = bottomBoxY + headerH + 16;

  const xOf = (id: string) => {
    const idx = actors.findIndex((a) => a.id === id);
    return padX + Math.max(0, idx) * gap + boxW / 2;
  };

  const actorSvg = actors
    .map((a, i) => {
      const x = padX + i * gap;
      const cx = x + boxW / 2;
      const lbl = escapeXml(truncateLabel(a.label, 18));
      return `<g>
  <line x1="${r1(cx)}" y1="${topY + headerH}" x2="${r1(cx)}" y2="${bottomBoxY}" stroke="currentColor" stroke-opacity="0.2" stroke-dasharray="4 4"/>
  <rect x="${r1(x)}" y="${topY}" width="${boxW}" height="${headerH}" rx="6" fill="currentColor" fill-opacity="0.07" stroke="currentColor" stroke-opacity="0.34"/>
  <text x="${r1(cx)}" y="${topY + 19}" text-anchor="middle" font-size="11.5" font-weight="500" fill="currentColor">${lbl}</text>
  <rect x="${r1(x)}" y="${bottomBoxY}" width="${boxW}" height="${headerH}" rx="6" fill="currentColor" fill-opacity="0.05" stroke="currentColor" stroke-opacity="0.28"/>
  <text x="${r1(cx)}" y="${bottomBoxY + 19}" text-anchor="middle" font-size="11.5" fill="currentColor" fill-opacity="0.85">${lbl}</text>
</g>`;
    })
    .join("\n");

  const eventsSvg = events
    .map((ev, idx) => {
      const y = bodyTop + idx * rowH;
      if (ev.kind === "note") {
        const xs = ev.actors.map(xOf);
        const minX = Math.min(...xs);
        const maxX = Math.max(...xs);
        const noteText = truncateLabel(ev.text, 30);
        const noteW = Math.max(90, Math.min(210, noteText.length * 6.5 + 18));
        const noteH = 24;
        let nx = (minX + maxX) / 2 - noteW / 2;
        if (ev.pos === "right") nx = maxX + 12;
        else if (ev.pos === "left") nx = minX - noteW - 12;
        nx = Math.max(8, Math.min(width - noteW - 8, nx));
        return `<g>
  <rect x="${r1(nx)}" y="${r1(y - 12)}" width="${r1(noteW)}" height="${noteH}" rx="4" fill="currentColor" fill-opacity="0.09" stroke="currentColor" stroke-opacity="0.28" stroke-dasharray="2 2"/>
  <text x="${r1(nx + noteW / 2)}" y="${r1(y + 4)}" text-anchor="middle" font-size="10.5" fill="currentColor" fill-opacity="0.88">${escapeXml(noteText)}</text>
</g>`;
      }

      const x1 = xOf(ev.from);
      const x2 = xOf(ev.to);
      const dash = ev.dashed ? ' stroke-dasharray="5 3"' : "";
      const label = escapeXml(truncateLabel(ev.text, 34));

      if (ev.from === ev.to) {
        const loopW = 36;
        const loopH = 18;
        return `<g>
  <path d="M ${r1(x1)} ${r1(y - 4)} H ${r1(x1 + loopW)} V ${r1(y + loopH - 4)} H ${r1(x1 + 2)}" fill="none" stroke="currentColor" stroke-opacity="0.52" stroke-width="1.3"${dash} marker-end="url(#${escapeXml(markerId)})"/>
  <text x="${r1(x1 + loopW + 6)}" y="${r1(y + 8)}" text-anchor="start" font-size="10.5" fill="currentColor" fill-opacity="0.85">${label}</text>
</g>`;
      }

      const dir = x2 > x1 ? 1 : -1;
      const endX = x2 - dir * 3;
      return `<g>
  <line x1="${r1(x1)}" y1="${r1(y)}" x2="${r1(endX)}" y2="${r1(y)}" stroke="currentColor" stroke-opacity="0.52" stroke-width="1.3"${dash} marker-end="url(#${escapeXml(markerId)})"/>
  <text x="${r1((x1 + x2) / 2)}" y="${r1(y - 7)}" text-anchor="middle" font-size="10.5" fill="currentColor" fill-opacity="0.88">${label}</text>
</g>`;
    })
    .join("\n");

  return wrapSvg(width, height, markerId, "Sequence diagram", `${actorSvg}\n${eventsSvg}`);
}

// ── State Diagram ──────────────────────────────────────────────────────────

function renderState(lines: string[], markerId: string): string | null {
  let direction: Direction = "TD";
  const states = new Map<string, { id: string; label: string; kind: "start" | "end" | "state" }>();
  const transitions: Array<{ from: string; to: string; label?: string }> = [];

  const ensureState = (id: string, kind: "start" | "end" | "state" = "state", label?: string) => {
    const existing = states.get(id);
    if (existing) {
      if (label) existing.label = label;
      return;
    }
    states.set(id, { id, label: label || id, kind });
  };

  for (const line of lines) {
    const dir = /^direction\s+(TD|TB|BT|LR|RL)\b/i.exec(line);
    if (dir) {
      const d = dir[1].toUpperCase();
      direction = d === "TB" ? "TD" : (d as Direction);
      continue;
    }
    if (/^(?:note|end note|state\s+\S+\s*\{|\})$/i.test(line)) continue;

    const alias = /^state\s+"([^"]+)"\s+as\s+([A-Za-z0-9_.-]+)$/i.exec(line);
    if (alias) {
      ensureState(alias[2], "state", cleanLabel(alias[1]));
      continue;
    }

    const trans = /^(\[\*\]|[A-Za-z0-9_.-]+)\s*--+>\s*(\[\*\]|[A-Za-z0-9_.-]+)(?:\s*:\s*(.+))?$/.exec(
      line
    );
    if (trans) {
      const fromId = trans[1] === "[*]" ? "__start__" : trans[1];
      const toId = trans[2] === "[*]" ? "__end__" : trans[2];
      ensureState(fromId, fromId === "__start__" ? "start" : "state");
      ensureState(toId, toId === "__end__" ? "end" : "state");
      transitions.push({ from: fromId, to: toId, label: trans[3] ? cleanLabel(trans[3]) : undefined });
      continue;
    }

    const desc = /^([A-Za-z0-9_.-]+)\s*:\s*(.+)$/.exec(line);
    if (desc) {
      ensureState(desc[1], "state", cleanLabel(desc[2]));
    }
  }

  if (states.size === 0) return null;

  const list = [...states.values()];
  const layoutNodes: LayoutNode[] = list.map((s) => {
    if (s.kind === "start") return { id: s.id, width: 20, height: 20 };
    if (s.kind === "end") return { id: s.id, width: 24, height: 24 };
    const w = Math.min(200, Math.max(92, Math.min(24, s.label.length) * 7.2 + 30));
    return { id: s.id, width: w, height: 38 };
  });

  const { positions, width, height } = layoutLayeredGraph(layoutNodes, transitions, direction, {
    layerGap: 56,
    nodeGap: 32,
    padding: 26,
  });

  const edgeSvg = transitions
    .map((t) => {
      const a = positions.get(t.from);
      const b = positions.get(t.to);
      if (!a || !b) return "";
      return renderCurvedEdge({ a, b, direction, label: t.label, arrow: true, markerId });
    })
    .join("\n");

  const nodeSvg = list
    .map((s) => {
      const b = positions.get(s.id)!;
      if (s.kind === "start") {
        return `<circle cx="${r1(b.cx)}" cy="${r1(b.cy)}" r="8" fill="currentColor" fill-opacity="0.8"/>`;
      }
      if (s.kind === "end") {
        return `<g>
  <circle cx="${r1(b.cx)}" cy="${r1(b.cy)}" r="10" fill="none" stroke="currentColor" stroke-opacity="0.7" stroke-width="1.6"/>
  <circle cx="${r1(b.cx)}" cy="${r1(b.cy)}" r="5.5" fill="currentColor" fill-opacity="0.8"/>
</g>`;
      }
      return `<g>
  <rect x="${r1(b.x)}" y="${r1(b.y)}" width="${r1(b.w)}" height="${r1(b.h)}" rx="12" fill="currentColor" fill-opacity="0.06" stroke="currentColor" stroke-opacity="0.34" stroke-width="1.2"/>
  <text x="${r1(b.cx)}" y="${r1(b.cy + 4)}" text-anchor="middle" font-size="11.5" fill="currentColor">${escapeXml(truncateLabel(s.label, 24))}</text>
</g>`;
    })
    .join("\n");

  return wrapSvg(width, height, markerId, "State diagram", `${edgeSvg}\n${nodeSvg}`);
}

// ── Class Diagram ──────────────────────────────────────────────────────────

type ClassDef = {
  id: string;
  fields: string[];
  methods: string[];
};

type ClassRel = {
  from: string;
  to: string;
  label?: string;
  dashed: boolean;
  arrow: boolean;
};

function renderClass(lines: string[], markerId: string): string | null {
  let direction: Direction = "TD";
  const classes = new Map<string, ClassDef>();
  const rels: ClassRel[] = [];

  const ensureClass = (id: string): ClassDef => {
    let cls = classes.get(id);
    if (!cls) {
      cls = { id, fields: [], methods: [] };
      classes.set(id, cls);
    }
    return cls;
  };

  const addMember = (cls: ClassDef, member: string) => {
    const clean = member.trim();
    if (!clean) return;
    if (clean.includes("(")) cls.methods.push(clean);
    else cls.fields.push(clean);
  };

  let openClass: ClassDef | null = null;
  for (const line of lines) {
    if (openClass) {
      if (line === "}") {
        openClass = null;
      } else {
        addMember(openClass, line);
      }
      continue;
    }

    const dir = /^direction\s+(TD|TB|BT|LR|RL)\b/i.exec(line);
    if (dir) {
      const d = dir[1].toUpperCase();
      direction = d === "TB" ? "TD" : (d as Direction);
      continue;
    }

    const blockStart = /^class\s+([A-Za-z0-9_.-]+)(?:\s*~[^~]+~)?\s*\{$/.exec(line);
    if (blockStart) {
      openClass = ensureClass(blockStart[1]);
      continue;
    }

    const emptyClass = /^class\s+([A-Za-z0-9_.-]+)\s*(?:\{\s*\})?$/.exec(line);
    if (emptyClass) {
      ensureClass(emptyClass[1]);
      continue;
    }

    const rel =
      /^([A-Za-z0-9_.-]+)\s*(?:"[^"]*"\s*)?(<\|--|--\|>|<\|\.\.|\.\.\|>|\*--|--\*|o--|--o|<--|-->|<\.\.|\.\.>|----|--|\.\.)\s*(?:"[^"]*"\s*)?([A-Za-z0-9_.-]+)(?:\s*:\s*(.+))?$/.exec(
        line
      );
    if (rel) {
      ensureClass(rel[1]);
      ensureClass(rel[3]);
      const op = rel[2];
      const reversed = op.startsWith("<") || op.startsWith("*") || op.startsWith("o");
      rels.push({
        from: reversed ? rel[3] : rel[1],
        to: reversed ? rel[1] : rel[3],
        label: rel[4] ? cleanLabel(rel[4]) : undefined,
        dashed: op.includes(".."),
        arrow: op.includes("<") || op.includes(">") || op.includes("|"),
      });
      continue;
    }

    const member = /^([A-Za-z0-9_.-]+)\s*:\s*(.+)$/.exec(line);
    if (member) {
      addMember(ensureClass(member[1]), member[2]);
    }
  }

  if (classes.size === 0) return null;

  const list = [...classes.values()];
  const headerH = 28;
  const rowH = 17;

  const layoutNodes: LayoutNode[] = list.map((c) => {
    const rows = [...c.fields, ...c.methods];
    const maxLen = Math.max(c.id.length + 2, ...rows.map((r) => Math.min(30, r.length)));
    const w = Math.min(230, Math.max(120, maxLen * 6.8 + 24));
    const h = headerH + (rows.length > 0 ? rows.length * rowH + 10 : 6);
    return { id: c.id, width: w, height: h };
  });

  const { positions, width, height } = layoutLayeredGraph(layoutNodes, rels, direction, {
    layerGap: 62,
    nodeGap: 34,
    padding: 26,
  });

  const edgeSvg = rels
    .map((rel) => {
      const a = positions.get(rel.from);
      const b = positions.get(rel.to);
      if (!a || !b) return "";
      return renderCurvedEdge({
        a,
        b,
        direction,
        label: rel.label,
        dashed: rel.dashed,
        arrow: rel.arrow,
        markerId,
      });
    })
    .join("\n");

  const nodeSvg = list
    .map((c) => {
      const b = positions.get(c.id)!;
      const rows = [...c.fields, ...c.methods];
      const rowsSvg = rows
        .map(
          (row, i) =>
            `<text x="${r1(b.x + 10)}" y="${r1(b.y + headerH + 15 + i * rowH)}" font-size="10.5" font-family="monospace" fill="currentColor" fill-opacity="0.82">${escapeXml(truncateLabel(row, 30))}</text>`
        )
        .join("\n");
      const divider =
        rows.length > 0
          ? `<line x1="${r1(b.x)}" y1="${r1(b.y + headerH)}" x2="${r1(b.x + b.w)}" y2="${r1(b.y + headerH)}" stroke="currentColor" stroke-opacity="0.24"/>`
          : "";
      return `<g>
  <rect x="${r1(b.x)}" y="${r1(b.y)}" width="${r1(b.w)}" height="${r1(b.h)}" rx="6" fill="currentColor" fill-opacity="0.05" stroke="currentColor" stroke-opacity="0.34" stroke-width="1.2"/>
  <rect x="${r1(b.x)}" y="${r1(b.y)}" width="${r1(b.w)}" height="${headerH}" rx="6" fill="currentColor" fill-opacity="0.07"/>
  <text x="${r1(b.cx)}" y="${r1(b.y + 18)}" text-anchor="middle" font-size="11.5" font-weight="600" fill="currentColor">${escapeXml(truncateLabel(c.id, 24))}</text>
  ${divider}
  ${rowsSvg}
</g>`;
    })
    .join("\n");

  return wrapSvg(width, height, markerId, "Class diagram", `${edgeSvg}\n${nodeSvg}`);
}

// ── ER Diagram ─────────────────────────────────────────────────────────────

type ErEntity = {
  id: string;
  attrs: Array<{ type: string; name: string; key: string }>;
};

type ErRel = {
  from: string;
  to: string;
  label?: string;
  dashed: boolean;
};

function renderEr(lines: string[], markerId: string): string | null {
  const entities = new Map<string, ErEntity>();
  const rels: ErRel[] = [];

  const ensureEntity = (id: string): ErEntity => {
    let ent = entities.get(id);
    if (!ent) {
      ent = { id, attrs: [] };
      entities.set(id, ent);
    }
    return ent;
  };

  let openEntity: ErEntity | null = null;
  for (const line of lines) {
    if (openEntity) {
      if (line === "}") {
        openEntity = null;
      } else {
        const parts = line.split(/\s+/);
        if (parts.length >= 2) {
          openEntity.attrs.push({
            type: parts[0],
            name: parts[1],
            key: parts[2] && /^(PK|FK|UK)$/i.test(parts[2]) ? parts[2].toUpperCase() : "",
          });
        }
      }
      continue;
    }

    const blockStart = /^([A-Za-z0-9_-]+)\s*\{$/.exec(line);
    if (blockStart) {
      openEntity = ensureEntity(blockStart[1]);
      continue;
    }

    const rel =
      /^([A-Za-z0-9_-]+)\s+([|o}][|o{])(--|\.\.)([|o{][|o}])\s+([A-Za-z0-9_-]+)(?:\s*:\s*(.+))?$/.exec(
        line
      );
    if (rel) {
      ensureEntity(rel[1]);
      ensureEntity(rel[5]);
      const card = `${cardSymbol(rel[2])}..${cardSymbol(rel[4])}`;
      const verb = rel[6] ? cleanLabel(rel[6]) : "";
      rels.push({
        from: rel[1],
        to: rel[5],
        label: verb ? `${verb} (${card})` : card,
        dashed: rel[3] === "..",
      });
    }
  }

  if (entities.size === 0) return null;

  const list = [...entities.values()];
  const headerH = 28;
  const rowH = 18;

  const layoutNodes: LayoutNode[] = list.map((e) => {
    const attrLens = e.attrs.map(
      (a) => a.type.length + a.name.length + (a.key ? a.key.length + 2 : 0) + 2
    );
    const maxLen = Math.max(e.id.length + 2, ...attrLens);
    const w = Math.min(240, Math.max(130, maxLen * 6.8 + 26));
    const h = headerH + (e.attrs.length > 0 ? e.attrs.length * rowH + 10 : 8);
    return { id: e.id, width: w, height: h };
  });

  const { positions, width, height } = layoutLayeredGraph(layoutNodes, rels, "LR", {
    layerGap: 78,
    nodeGap: 32,
    padding: 26,
  });

  const edgeSvg = rels
    .map((rel) => {
      const a = positions.get(rel.from);
      const b = positions.get(rel.to);
      if (!a || !b) return "";
      return renderCurvedEdge({
        a,
        b,
        direction: "LR",
        label: rel.label,
        dashed: rel.dashed,
        arrow: false,
        markerId,
      });
    })
    .join("\n");

  const nodeSvg = list
    .map((e) => {
      const b = positions.get(e.id)!;
      const rowsSvg = e.attrs
        .map((attr, i) => {
          const y = b.y + headerH + 16 + i * rowH;
          const leftText = `${attr.type} ${attr.name}`;
          return `<g>
  <text x="${r1(b.x + 10)}" y="${r1(y)}" font-size="10.5" font-family="monospace" fill="currentColor" fill-opacity="0.84">${escapeXml(truncateLabel(leftText, 24))}</text>
  ${attr.key ? `<text x="${r1(b.x + b.w - 10)}" y="${r1(y)}" text-anchor="end" font-size="9.5" font-weight="600" fill="currentColor" fill-opacity="0.58">${escapeXml(attr.key)}</text>` : ""}
</g>`;
        })
        .join("\n");
      const divider =
        e.attrs.length > 0
          ? `<line x1="${r1(b.x)}" y1="${r1(b.y + headerH)}" x2="${r1(b.x + b.w)}" y2="${r1(b.y + headerH)}" stroke="currentColor" stroke-opacity="0.24"/>`
          : "";
      return `<g>
  <rect x="${r1(b.x)}" y="${r1(b.y)}" width="${r1(b.w)}" height="${r1(b.h)}" rx="6" fill="currentColor" fill-opacity="0.05" stroke="currentColor" stroke-opacity="0.34" stroke-width="1.2"/>
  <rect x="${r1(b.x)}" y="${r1(b.y)}" width="${r1(b.w)}" height="${headerH}" rx="6" fill="currentColor" fill-opacity="0.08"/>
  <text x="${r1(b.cx)}" y="${r1(b.y + 18)}" text-anchor="middle" font-size="11.5" font-weight="600" fill="currentColor">${escapeXml(truncateLabel(e.id, 24))}</text>
  ${divider}
  ${rowsSvg}
</g>`;
    })
    .join("\n");

  return wrapSvg(width, height, markerId, "Entity-relationship diagram", `${edgeSvg}\n${nodeSvg}`);
}

function cardSymbol(raw: string): string {
  if (raw.includes("{") || raw.includes("}")) return "N";
  if (raw.includes("o")) return "0..1";
  return "1";
}

// ── Shared XML Helpers ─────────────────────────────────────────────────────

function wrapSvg(
  width: number,
  height: number,
  markerId: string,
  ariaLabel: string,
  body: string
): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(ariaLabel)}">
  <defs>
    <marker id="${escapeXml(markerId)}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1 L 9 5 L 0 9 z" fill="currentColor" fill-opacity="0.55"/>
    </marker>
  </defs>
  ${body}
</svg>`;
}

function cleanLabel(s: string): string {
  return s
    .trim()
    .replace(/^"(.*)"$/, "$1")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/\s+/g, " ");
}

function truncateLabel(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function r1(n: number): number {
  return Math.round(n * 10) / 10;
}

function escapeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
