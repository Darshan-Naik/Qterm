import { CHART_PALETTE } from "@/features/chat/chatChart";
import type { GraphRow } from "./graphLayout";

const LANE = 12;
const PAD = 8;

const laneX = (column: number) => PAD + column * LANE;
const colorOf = (i: number) => CHART_PALETTE[i % CHART_PALETTE.length];

/**
 * The lanes for one row. `continuation` draws only straight lanes, for the
 * file rows under an opened commit so the graph stays connected.
 */
export function GitGraphLanes({
  row,
  height,
  continuation = false,
  head = false,
}: {
  row: GraphRow;
  height: number;
  continuation?: boolean;
  head?: boolean;
}) {
  const width = Math.max(row.width, 1) * LANE + PAD;
  const mid = height / 2;
  if (continuation) {
    const lanes = [...row.through, ...row.outgoing.map((e) => ({ column: e.to, color: e.color }))];
    return (
      <svg width={width} height={height} className="shrink-0" aria-hidden>
        {lanes.map((l, i) => (
          <line
            key={i}
            x1={laneX(l.column)}
            y1={0}
            x2={laneX(l.column)}
            y2={height}
            stroke={colorOf(l.color)}
            strokeWidth={1.5}
            opacity={0.7}
          />
        ))}
      </svg>
    );
  }
  return (
    <svg width={width} height={height} className="shrink-0" aria-hidden>
      {row.through.map((t) => (
        <line
          key={`t-${t.column}`}
          x1={laneX(t.column)}
          y1={0}
          x2={laneX(t.column)}
          y2={height}
          stroke={colorOf(t.color)}
          strokeWidth={1.5}
          opacity={0.7}
        />
      ))}
      {row.incoming.map((e, i) => (
        <path
          key={`i-${i}`}
          d={`M ${laneX(e.from)} 0 C ${laneX(e.from)} ${mid}, ${laneX(e.to)} ${mid}, ${laneX(e.to)} ${mid}`}
          fill="none"
          stroke={colorOf(e.color)}
          strokeWidth={1.5}
          opacity={0.8}
        />
      ))}
      {row.outgoing.map((e, i) => (
        <path
          key={`o-${i}`}
          d={`M ${laneX(e.from)} ${mid} C ${laneX(e.from)} ${height}, ${laneX(e.to)} ${height}, ${laneX(e.to)} ${height}`}
          fill="none"
          stroke={colorOf(e.color)}
          strokeWidth={1.5}
          opacity={0.8}
        />
      ))}
      {head ? (
        <circle cx={laneX(row.column)} cy={mid} r={4.5} fill="none" stroke={colorOf(row.color)} strokeWidth={2} />
      ) : (
        <circle cx={laneX(row.column)} cy={mid} r={3.5} fill={colorOf(row.color)} />
      )}
    </svg>
  );
}
