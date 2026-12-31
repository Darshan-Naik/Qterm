import { markdownPreview } from "../../lib/inlineMarkdown.ts";

/**
 * Pure geometry, layout, hit-testing, and viewport math for the team canvas.
 *
 * Kept free of React and DOM APIs so every transform, layout rule, and bezier
 * curve can be exercised directly under Node's test runner.
 */

export const NODE_W = 192;
export const NODE_H = 62;
export const GAP_X = 28;
export const GAP_Y = 44;
export const RELEASED_GAP_Y = 62;
export const HIT_SLOP = 10;
export const MIN_ZOOM = 0.35;
export const MAX_ZOOM = 1.85;
export const FIT_PAD = 32;
export const FIT_PAD_BOTTOM = 48;

export type Point = { x: number; y: number };

export type Bounds = {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
};

export type ViewportTransform = {
  x: number;
  y: number;
  k: number;
};

export type CubicCurve = {
  p0: Point;
  p1: Point;
  p2: Point;
  p3: Point;
  d: string;
};

export type OrchestratorMessageKind =
  | "brief"
  | "hire"
  | "dismiss"
  | "handoff"
  | "question"
  | "answer"
  | "progress"
  | "result"
  | "blocked"
  | "gate-request"
  | "gate-decision"
  | "user"
  | "relay"
  | "note"
  // Older logs.
  | "message"
  | "report";

export const ORCHESTRATOR_MESSAGE_KINDS: readonly OrchestratorMessageKind[] = [
  "brief",
  "hire",
  "dismiss",
  "handoff",
  "question",
  "answer",
  "progress",
  "result",
  "blocked",
  "gate-request",
  "gate-decision",
  "user",
  "relay",
  "note",
  "message",
  "report",
];

export type OrchestratorMessageRecord = {
  id: string;
  orchestratorId: string;
  fromSessionId: string;
  toSessionId: string;
  fromName?: string;
  toName?: string;
  kind: OrchestratorMessageKind;
  body: string;
  artifacts?: string[];
  relayToSessionId?: string;
  ts: number;
};

/** The orchestrator's own node: the graph's root, and the user's end of its messages. */
export const ROOT_ID = "orchestrator";

/** The nodes a message goes between. One without a sender or a receiver is from or to the user. */
export function messageEnds(msg: Pick<OrchestratorMessageRecord, "fromSessionId" | "toSessionId">): {
  from: string;
  to: string;
} | null {
  const from = msg.fromSessionId || ROOT_ID;
  const to = msg.toSessionId || ROOT_ID;
  // A note on the record is between nobody.
  return from === to ? null : { from, to };
}

export type LayoutMemberInput = {
  sessionId: string;
  role: string;
  state?: string;
  reportsTo?: string;
};

export type LaidOutNode = {
  sessionId: string;
  x: number;
  y: number;
  depth: number;
  tier: "lead" | "active" | "released";
};

export type LayoutEdge = {
  id: string;
  fromId: string;
  toId: string;
};

export type TeamGraphLayout = {
  nodes: LaidOutNode[];
  edges: LayoutEdge[];
  width: number;
  height: number;
};

const round1 = (n: number): number => Math.round(n * 10) / 10;

const chunk = <T,>(items: T[], size: number): T[][] => {
  if (size <= 0 || !Number.isFinite(size)) return items.length ? [items] : [];
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
};

/**
 * Lay out a team:
 * - Lead centered at the top (`y = 0`).
 * - Active members in tidy layered rows below the lead, respecting `reportsTo`
 *   hierarchy when present and wrapping to `maxWidth` when constrained.
 * - Released (`dismissed`) members grouped in a quiet row beneath active nodes.
 */
export function layoutTeamMembers(
  members: readonly LayoutMemberInput[],
  leadSessionId?: string,
  maxWidth = 0
): TeamGraphLayout {
  if (members.length === 0) {
    return { nodes: [], edges: [], width: 0, height: 0 };
  }

  const byId = new Map<string, LayoutMemberInput>();
  for (const m of members) {
    if (m.sessionId && !byId.has(m.sessionId)) byId.set(m.sessionId, m);
  }
  const unique = [...byId.values()];
  if (unique.length === 0) {
    return { nodes: [], edges: [], width: 0, height: 0 };
  }

  const lead =
    unique.find((m) => leadSessionId && m.sessionId === leadSessionId) ??
    unique.find((m) => m.role === "lead") ??
    unique.find((m) => m.state !== "dismissed") ??
    unique[0];

  const activeMembers = unique.filter(
    (m) => m.sessionId !== lead.sessionId && m.state !== "dismissed"
  );
  const releasedMembers = unique.filter(
    (m) => m.sessionId !== lead.sessionId && m.state === "dismissed"
  );

  const activeSet = new Set([lead.sessionId, ...activeMembers.map((m) => m.sessionId)]);

  // Build parent -> children map among active members (defaulting to lead).
  const childrenOf = new Map<string, LayoutMemberInput[]>();
  const parentOf = new Map<string, string>();
  const addChild = (parentId: string, child: LayoutMemberInput) => {
    const list = childrenOf.get(parentId);
    if (list) list.push(child);
    else childrenOf.set(parentId, [child]);
    parentOf.set(child.sessionId, parentId);
  };

  for (const member of activeMembers) {
    const candidate =
      member.reportsTo &&
      member.reportsTo !== member.sessionId &&
      activeSet.has(member.reportsTo)
        ? member.reportsTo
        : lead.sessionId;
    addChild(candidate, member);
  }

  // Depth-first traversal from lead, guarding against cycles in `reportsTo`.
  const depthOf = new Map<string, number>();
  const orderedActive: LayoutMemberInput[] = [];
  const visited = new Set<string>();

  const walk = (member: LayoutMemberInput, level: number) => {
    if (visited.has(member.sessionId)) return;
    visited.add(member.sessionId);
    depthOf.set(member.sessionId, level);
    orderedActive.push(member);
    for (const child of childrenOf.get(member.sessionId) ?? []) {
      walk(child, level + 1);
    }
  };
  walk(lead, 0);

  // Any member trapped in a disconnected cycle gets attached beneath the lead.
  for (const member of activeMembers) {
    if (!visited.has(member.sessionId)) {
      parentOf.set(member.sessionId, lead.sessionId);
      walk(member, 1);
    }
  }

  const perRow =
    maxWidth > 0
      ? Math.max(1, Math.floor((maxWidth + GAP_X) / (NODE_W + GAP_X)))
      : Number.POSITIVE_INFINITY;

  // Group non-lead active members by depth level.
  const levels = [
    ...new Set(
      orderedActive
        .filter((m) => m.sessionId !== lead.sessionId)
        .map((m) => depthOf.get(m.sessionId) ?? 1)
    ),
  ].sort((a, b) => a - b);

  const rowGroups: { members: LayoutMemberInput[]; tier: "lead" | "active" | "released"; depth: number }[] = [
    { members: [lead], tier: "lead", depth: 0 },
  ];

  for (const level of levels) {
    const atLevel = orderedActive.filter(
      (m) => m.sessionId !== lead.sessionId && (depthOf.get(m.sessionId) ?? 1) === level
    );
    for (const group of chunk(atLevel, perRow)) {
      rowGroups.push({ members: group, tier: "active", depth: level });
    }
  }

  const maxDepth = levels.length ? levels[levels.length - 1] + 1 : 1;
  for (const group of chunk(releasedMembers, perRow)) {
    rowGroups.push({ members: group, tier: "released", depth: maxDepth });
  }

  const widestCount = Math.max(1, ...rowGroups.map((r) => r.members.length));
  const contentWidth = widestCount * NODE_W + (widestCount - 1) * GAP_X;

  const nodes: LaidOutNode[] = [];
  const position = new Map<string, Point>();
  let cursorY = 0;
  let sawReleased = false;

  for (let rowIndex = 0; rowIndex < rowGroups.length; rowIndex += 1) {
    const row = rowGroups[rowIndex];
    if (rowIndex > 0) {
      if (row.tier === "released" && !sawReleased) {
        cursorY += NODE_H + RELEASED_GAP_Y;
        sawReleased = true;
      } else {
        cursorY += NODE_H + GAP_Y;
      }
    }

    const rowWidth = row.members.length * NODE_W + (row.members.length - 1) * GAP_X;
    const startX = Math.max(0, (contentWidth - rowWidth) / 2);

    // Subtle radial arc for wide active sibling rows (3+ peers) so links fan out cleanly.
    const arcActive = row.tier === "active" && row.members.length >= 3;
    const midIdx = (row.members.length - 1) / 2;
    let rowMaxArc = 0;

    row.members.forEach((member, idx) => {
      const norm = midIdx > 0 ? Math.abs(idx - midIdx) / midIdx : 0;
      const arcOffset = arcActive ? Math.round((1 - norm * norm) * 14) : 0;
      if (arcOffset > rowMaxArc) rowMaxArc = arcOffset;
      const pt = {
        x: Math.round(startX + idx * (NODE_W + GAP_X)),
        y: Math.round(cursorY + arcOffset),
      };
      position.set(member.sessionId, pt);
      nodes.push({
        sessionId: member.sessionId,
        x: pt.x,
        y: pt.y,
        depth: row.depth,
        tier: row.tier,
      });
    });

    cursorY += rowMaxArc;
  }

  const edges: LayoutEdge[] = [];
  for (const member of activeMembers) {
    const parentId = parentOf.get(member.sessionId) ?? lead.sessionId;
    if (parentId !== member.sessionId && position.has(parentId) && position.has(member.sessionId)) {
      edges.push({
        id: `${parentId}:${member.sessionId}`,
        fromId: parentId,
        toId: member.sessionId,
      });
    }
  }
  for (const member of releasedMembers) {
    const parentId =
      member.reportsTo && member.reportsTo !== member.sessionId && position.has(member.reportsTo)
        ? member.reportsTo
        : lead.sessionId;
    if (parentId !== member.sessionId && position.has(parentId) && position.has(member.sessionId)) {
      edges.push({
        id: `${parentId}:${member.sessionId}`,
        fromId: parentId,
        toId: member.sessionId,
      });
    }
  }

  const width = Math.max(contentWidth, NODE_W);
  const height = Math.max(...nodes.map((n) => n.y + NODE_H), NODE_H);
  return { nodes, edges, width, height };
}

/**
 * Cubic Bezier curve leaving from the facing side of `from` and arriving at the
 * facing side of `to`. `bow` pushes control handles perpendicular to the chord so
 * peer links curve away from reporting lines instead of overlapping them.
 */
export function cubicBetween(
  from: Point,
  to: Point,
  bow = 0,
  nodeW = NODE_W,
  nodeH = NODE_H
): CubicCurve {
  const a = { x: from.x + nodeW / 2, y: from.y + nodeH / 2 };
  const b = { x: to.x + nodeW / 2, y: to.y + nodeH / 2 };
  const dx = b.x - a.x;
  const dy = b.y - a.y;

  // Compare in node-aspect terms so side-by-side nodes connect left/right rather than top/bottom.
  const vertical = Math.abs(dy) * (nodeW / nodeH) >= Math.abs(dx) * 1.15;

  let p0: Point;
  let p3: Point;
  let n0: Point;
  let n3: Point;
  if (vertical) {
    const down = dy >= 0;
    p0 = { x: a.x, y: down ? from.y + nodeH : from.y };
    p3 = { x: b.x, y: down ? to.y : to.y + nodeH };
    n0 = { x: 0, y: down ? 1 : -1 };
    n3 = { x: 0, y: down ? -1 : 1 };
  } else {
    const right = dx >= 0;
    p0 = { x: right ? from.x + nodeW : from.x, y: a.y };
    p3 = { x: right ? to.x : to.x + nodeW, y: b.y };
    n0 = { x: right ? 1 : -1, y: 0 };
    n3 = { x: right ? -1 : 1, y: 0 };
  }

  const span = vertical ? Math.abs(p3.y - p0.y) : Math.abs(p3.x - p0.x);
  const reach = Math.max(28, span / 2);
  const chordLen = Math.hypot(p3.x - p0.x, p3.y - p0.y) || 1;
  const perp = { x: -(p3.y - p0.y) / chordLen, y: (p3.x - p0.x) / chordLen };

  const p1: Point = {
    x: p0.x + n0.x * reach + perp.x * bow,
    y: p0.y + n0.y * reach + perp.y * bow,
  };
  const p2: Point = {
    x: p3.x + n3.x * reach + perp.x * bow,
    y: p3.y + n3.y * reach + perp.y * bow,
  };

  return {
    p0,
    p1,
    p2,
    p3,
    d: `M${round1(p0.x)},${round1(p0.y)} C${round1(p1.x)},${round1(p1.y)} ${round1(p2.x)},${round1(p2.y)} ${round1(p3.x)},${round1(p3.y)}`,
  };
}

/** Evaluate a cubic Bezier curve at parameter `t` in [0, 1]. */
export function pointAt(c: CubicCurve, t: number): Point {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const cc = 3 * u * t * t;
  const d = t * t * t;
  return {
    x: a * c.p0.x + b * c.p1.x + cc * c.p2.x + d * c.p3.x,
    y: a * c.p0.y + b * c.p1.y + cc * c.p2.y + d * c.p3.y,
  };
}

/** Midpoint of a cubic curve (used for traffic count pills). */
export function midpointOf(c: CubicCurve): Point {
  return pointAt(c, 0.5);
}

/** Approximate arc length of a cubic curve so spark flight speed stays consistent. */
export function approxLength(c: CubicCurve, steps = 12): number {
  let len = 0;
  let prev = c.p0;
  for (let i = 1; i <= steps; i += 1) {
    const p = pointAt(c, i / steps);
    len += Math.hypot(p.x - prev.x, p.y - prev.y);
    prev = p;
  }
  return len;
}

/** Symmetric unordered key for a pair of node IDs. */
export function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/**
 * Hit-test a canvas-space point against node rectangles (for drag-to-relay drops).
 * When multiple rects overlap within `slop`, returns the node whose center is closest.
 */
export function hitTestNode(
  point: Point,
  rects: Record<string, Point>,
  options?: {
    excludeIds?: ReadonlySet<string>;
    slop?: number;
    nodeW?: number;
    nodeH?: number;
  }
): string | null {
  const slop = options?.slop ?? HIT_SLOP;
  const nodeW = options?.nodeW ?? NODE_W;
  const nodeH = options?.nodeH ?? NODE_H;
  const exclude = options?.excludeIds;

  let bestId: string | null = null;
  let bestDist = Number.POSITIVE_INFINITY;

  for (const [id, r] of Object.entries(rects)) {
    if (exclude?.has(id)) continue;
    if (
      point.x >= r.x - slop &&
      point.x <= r.x + nodeW + slop &&
      point.y >= r.y - slop &&
      point.y <= r.y + nodeH + slop
    ) {
      const cx = r.x + nodeW / 2;
      const cy = r.y + nodeH / 2;
      const dist = Math.hypot(point.x - cx, point.y - cy);
      if (dist < bestDist) {
        bestDist = dist;
        bestId = id;
      }
    }
  }
  return bestId;
}

/** Compute axis-aligned bounding box of all node rects. */
export function computeBounds(
  rects: Record<string, Point>,
  nodeW = NODE_W,
  nodeH = NODE_H
): Bounds | null {
  const all = Object.values(rects);
  if (all.length === 0) return null;
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const p of all) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x + nodeW > maxX) maxX = p.x + nodeW;
    if (p.y + nodeH > maxY) maxY = p.y + nodeH;
  }
  return { minX, minY, maxX, maxY };
}

export function clampZoom(k: number, minZoom = MIN_ZOOM, maxZoom = MAX_ZOOM): number {
  return Math.min(maxZoom, Math.max(minZoom, k));
}

/** Compute the pan/zoom transform that centers `bounds` cleanly inside a viewport. */
export function fitViewportToBounds(
  bounds: Bounds | null,
  viewportW: number,
  viewportH: number,
  opts?: { pad?: number; padBottom?: number; minZoom?: number; maxZoom?: number }
): ViewportTransform {
  if (!bounds || viewportW <= 0 || viewportH <= 0) {
    return { x: 0, y: 0, k: 1 };
  }
  const pad = opts?.pad ?? FIT_PAD;
  const padBottom = opts?.padBottom ?? FIT_PAD_BOTTOM;
  const minZoom = opts?.minZoom ?? MIN_ZOOM;
  const maxZoom = opts?.maxZoom ?? MAX_ZOOM;

  const bw = Math.max(1, bounds.maxX - bounds.minX);
  const bh = Math.max(1, bounds.maxY - bounds.minY);
  const availW = Math.max(1, viewportW - pad * 2);
  const availH = Math.max(1, viewportH - pad - padBottom);
  const k = clampZoom(Math.min(1, availW / bw, availH / bh), minZoom, maxZoom);
  return {
    k,
    x: (viewportW - bw * k) / 2 - bounds.minX * k,
    y: pad + (availH - bh * k) / 2 - bounds.minY * k,
  };
}

/** Zoom around a viewport point `(cx, cy)` so the canvas point beneath the cursor stays fixed. */
export function zoomViewportAround(
  view: ViewportTransform,
  factor: number,
  cx: number,
  cy: number,
  opts?: { minZoom?: number; maxZoom?: number }
): ViewportTransform {
  const k = clampZoom(view.k * factor, opts?.minZoom, opts?.maxZoom);
  const ratio = k / view.k;
  return {
    k,
    x: cx - (cx - view.x) * ratio,
    y: cy - (cy - view.y) * ratio,
  };
}

/** Convert screen/client coordinates inside a container into canvas-space coordinates. */
export function screenToCanvas(
  clientX: number,
  clientY: number,
  containerLeft: number,
  containerTop: number,
  view: ViewportTransform
): Point {
  return {
    x: (clientX - containerLeft - view.x) / view.k,
    y: (clientY - containerTop - view.y) / view.k,
  };
}

const KIND_COLORS: Record<OrchestratorMessageKind, string> = {
  brief: "var(--color-primary)",
  hire: "var(--color-status-success)",
  dismiss: "var(--color-status-idle)",
  handoff: "var(--color-status-running)",
  question: "var(--color-status-waiting)",
  answer: "var(--color-status-running)",
  progress: "var(--color-status-running)",
  result: "var(--color-status-success)",
  blocked: "var(--color-status-error)",
  "gate-request": "var(--color-status-waiting)",
  "gate-decision": "var(--color-status-waiting)",
  user: "var(--color-primary)",
  relay: "var(--color-status-waiting)",
  note: "var(--color-status-idle)",
  message: "var(--color-status-running)",
  report: "var(--color-status-success)",
};

const KIND_LABELS: Record<OrchestratorMessageKind, string> = {
  brief: "Brief",
  hire: "Hired",
  dismiss: "Released",
  handoff: "Handoff",
  question: "Question",
  answer: "Answer",
  progress: "Progress",
  result: "Result",
  blocked: "Blocked",
  "gate-request": "Approval asked",
  "gate-decision": "Approval",
  user: "Direct",
  relay: "Relay",
  note: "Note",
  message: "Message",
  report: "Report",
};

export function messageKindColor(kind: OrchestratorMessageKind): string {
  return KIND_COLORS[kind] ?? "var(--color-status-idle)";
}

export function messageKindLabel(kind: OrchestratorMessageKind): string {
  return KIND_LABELS[kind] ?? "Message";
}

/** A message body as one line, for arrival bubbles and tooltips. */
export function previewMessageBody(body: string, max = 88): string {
  return markdownPreview(body, max);
}
