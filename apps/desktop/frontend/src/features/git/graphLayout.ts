import type { GitGraphCommit } from "./types";

export type GraphEdge = { from: number; to: number; color: number };

export type GraphRow = {
  commit: GitGraphCommit;
  column: number;
  color: number;
  through: { column: number; color: number }[];
  incoming: GraphEdge[];
  outgoing: GraphEdge[];
  width: number;
};

type Lane = { hash: string; color: number } | null;

function firstFree(lanes: Lane[]): number {
  const idx = lanes.indexOf(null);
  return idx === -1 ? lanes.length : idx;
}

/** Assign lanes and edges for a children-before-parents commit list. */
export function buildGraphRows(commits: GitGraphCommit[]): GraphRow[] {
  const lanes: Lane[] = [];
  let nextColor = 0;
  const rows: GraphRow[] = [];

  for (const commit of commits) {
    const incoming: GraphEdge[] = [];
    let column = -1;
    let color = -1;
    lanes.forEach((lane, i) => {
      if (!lane || lane.hash !== commit.hash) return;
      if (column === -1) {
        column = i;
        color = lane.color;
      }
      incoming.push({ from: i, to: column, color: lane.color });
    });
    const widthBefore = lanes.length;
    if (column === -1) {
      column = firstFree(lanes);
      color = nextColor++;
    }

    const through: GraphRow["through"] = [];
    lanes.forEach((lane, i) => {
      if (lane && lane.hash !== commit.hash) through.push({ column: i, color: lane.color });
    });

    for (const edge of incoming) lanes[edge.from] = null;
    lanes[column] = null;

    const outgoing: GraphEdge[] = [];
    commit.parents.forEach((parent, idx) => {
      const existing = lanes.findIndex((lane) => lane?.hash === parent);
      if (existing !== -1) {
        outgoing.push({ from: column, to: existing, color: lanes[existing]!.color });
        return;
      }
      const target = idx === 0 ? column : firstFree(lanes);
      const laneColor = idx === 0 ? color : nextColor++;
      lanes[target] = { hash: parent, color: laneColor };
      outgoing.push({ from: column, to: target, color: laneColor });
    });

    while (lanes.length > 0 && lanes[lanes.length - 1] === null) lanes.pop();

    rows.push({
      commit,
      column,
      color,
      through,
      incoming,
      outgoing,
      width: Math.max(widthBefore, lanes.length, column + 1),
    });
  }
  return rows;
}

export const GRAPH_LANE_COLORS = [
  "#60a5fa",
  "#34d399",
  "#fbbf24",
  "#f472b6",
  "#a78bfa",
  "#fb923c",
  "#22d3ee",
  "#f87171",
];
