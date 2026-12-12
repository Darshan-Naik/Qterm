/**
 * Tiny mermaid subset renderer (flowchart + sequence).
 * Keeps the chat path free of a heavy diagram runtime.
 */

type Node = { id: string; label: string };
type Edge = { from: string; to: string; label?: string };

export function renderMermaidSvg(source: string, markerId = "qterm-arrow"): string | null {
  const text = source.trim();
  if (!text) return null;
  const first = text.split(/\n/)[0]?.trim().toLowerCase() || "";
  if (first.startsWith("sequencediagram")) {
    return renderSequence(text, markerId);
  }
  if (
    first.startsWith("flowchart") ||
    first.startsWith("graph ") ||
    first.includes("-->") ||
    first.includes("---")
  ) {
    return renderFlow(text, markerId);
  }
  if (/\w+\s*--+>/.test(text) || /\w+\s*-->/.test(text)) {
    return renderFlow(text, markerId);
  }
  return null;
}

function renderFlow(source: string, markerId: string): string | null {
  const nodes = new Map<string, Node>();
  const edges: Edge[] = [];
  const lines = source.split(/\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith("flowchart") || line.startsWith("graph")) continue;
    // Support labels on both source and target nodes, e.g. A[Start] --> B[End]
    const edgeMatch = line.match(
      /^(\w+)(?:\[([^\]]+)\]|\(([^)]+)\)|\{([^}]+)\})?\s*(-->|---|-.->)\s*(?:\|([^|]+)\|)?\s*(\w+)(?:\[([^\]]+)\]|\(([^)]+)\)|\{([^}]+)\})?/
    );
    if (edgeMatch) {
      const from = edgeMatch[1];
      const fromLabel = edgeMatch[2] || edgeMatch[3] || edgeMatch[4];
      const to = edgeMatch[7];
      const toLabel = edgeMatch[8] || edgeMatch[9] || edgeMatch[10];
      ensureNode(nodes, from, fromLabel);
      ensureNode(nodes, to, toLabel);
      edges.push({ from, to, label: edgeMatch[6]?.trim() });
      continue;
    }
    const nodeMatch = line.match(/^(\w+)(?:\[([^\]]+)\]|\(([^)]+)\)|\{([^}]+)\})/);
    if (nodeMatch) {
      ensureNode(nodes, nodeMatch[1], nodeMatch[2] || nodeMatch[3] || nodeMatch[4]);
    }
  }
  if (nodes.size === 0) return null;

  const list = [...nodes.values()];
  const cols = Math.min(4, Math.max(1, Math.ceil(Math.sqrt(list.length))));
  const boxW = Math.min(180, Math.max(120, Math.max(...list.map((n) => n.label.length * 7 + 28))));
  const gapX = boxW + 44;
  const gapY = 86;
  const positions = new Map<string, { x: number; y: number }>();
  list.forEach((n, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    positions.set(n.id, { x: 24 + col * gapX, y: 24 + row * gapY });
  });
  const width = 24 + cols * gapX;
  const height = 24 + Math.ceil(list.length / cols) * gapY;

  const nodeSvg = list
    .map((n) => {
      const p = positions.get(n.id)!;
      const truncated = n.label.length > 22 ? `${n.label.slice(0, 21)}…` : n.label;
      const label = escapeXml(truncated);
      return `<g>
  <rect x="${p.x}" y="${p.y}" width="${boxW}" height="38" rx="8" fill="currentColor" fill-opacity="0.06" stroke="currentColor" stroke-opacity="0.32"/>
  <text x="${p.x + boxW / 2}" y="${p.y + 23}" text-anchor="middle" font-size="11" fill="currentColor">${label}</text>
</g>`;
    })
    .join("\n");

  const edgeSvg = edges
    .map((e) => {
      const a = positions.get(e.from);
      const b = positions.get(e.to);
      if (!a || !b) return "";
      const x1 = a.x + boxW;
      const y1 = a.y + 19;
      const x2 = b.x;
      const y2 = b.y + 19;
      const midX = (x1 + x2) / 2;
      const midY = (y1 + y2) / 2;
      const label = e.label
        ? `<text x="${midX}" y="${midY - 4}" text-anchor="middle" font-size="10" fill="currentColor" fill-opacity="0.7">${escapeXml(e.label)}</text>`
        : "";
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="currentColor" stroke-opacity="0.4" marker-end="url(#${escapeXml(markerId)})"/>${label}`;
    })
    .join("\n");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Diagram">
  <defs>
    <marker id="${escapeXml(markerId)}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor" fill-opacity="0.45"/>
    </marker>
  </defs>
  ${edgeSvg}
  ${nodeSvg}
</svg>`;
}

function renderSequence(source: string, markerId: string): string | null {
  const actors: string[] = [];
  const messages: { from: string; to: string; text: string }[] = [];
  for (const raw of source.split(/\n/)) {
    const line = raw.trim();
    if (!line || /^sequenceDiagram/i.test(line)) continue;
    const participant = line.match(/^participant\s+(\w+)(?:\s+as\s+(.+))?/i);
    if (participant) {
      const name = (participant[2] || participant[1]).trim();
      if (!actors.includes(name)) actors.push(name);
      continue;
    }
    const msg = line.match(/^(\w+)\s*(-->>|->>|->)\s*(\w+)\s*:\s*(.+)$/);
    if (msg) {
      if (!actors.includes(msg[1])) actors.push(msg[1]);
      if (!actors.includes(msg[3])) actors.push(msg[3]);
      messages.push({ from: msg[1], to: msg[3], text: msg[4].trim() });
    }
  }
  if (actors.length === 0) return null;
  const boxW = Math.min(130, Math.max(84, Math.max(...actors.map((a) => a.length * 7 + 20))));
  const gap = boxW + 56;
  const width = 40 + actors.length * gap;
  const height = 60 + messages.length * 36 + 40;
  const xOf = (name: string) => 24 + actors.indexOf(name) * gap + boxW / 2;

  const actorSvg = actors
    .map((a, i) => {
      const x = 24 + i * gap;
      return `<rect x="${x}" y="12" width="${boxW}" height="28" rx="6" fill="currentColor" fill-opacity="0.06" stroke="currentColor" stroke-opacity="0.32"/>
  <text x="${x + boxW / 2}" y="30" text-anchor="middle" font-size="11" fill="currentColor">${escapeXml(a)}</text>
  <line x1="${x + boxW / 2}" y1="40" x2="${x + boxW / 2}" y2="${height - 12}" stroke="currentColor" stroke-opacity="0.2" stroke-dasharray="3 3"/>`;
    })
    .join("\n");

  const msgSvg = messages
    .map((m, i) => {
      const y = 64 + i * 36;
      const x1 = xOf(m.from);
      const x2 = xOf(m.to);
      return `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="currentColor" stroke-opacity="0.45" marker-end="url(#${escapeXml(markerId)})"/>
  <text x="${(x1 + x2) / 2}" y="${y - 6}" text-anchor="middle" font-size="10" fill="currentColor">${escapeXml(m.text)}</text>`;
    })
    .join("\n");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Sequence diagram">
  <defs>
    <marker id="${escapeXml(markerId)}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor" fill-opacity="0.45"/>
    </marker>
  </defs>
  ${actorSvg}
  ${msgSvg}
</svg>`;
}

function ensureNode(map: Map<string, Node>, id: string, label?: string) {
  const existing = map.get(id);
  if (existing) {
    if (label) existing.label = label;
    return;
  }
  map.set(id, { id, label: label || id });
}

function escapeXml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
