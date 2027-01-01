import { useEffect, useId, useRef, useState } from "react";
import { cubicBetween, pointAt, type Point, type OrchestratorMessageRecord } from "./graphGeometry";

/**
 * Animated message sparks travelling along active links.
 *
 * Isolated in its own component with a self-stopping animation loop so only
 * this lightweight SVG ticks at 60fps while sparks are in flight.
 */

export type SparkItem = {
  id: string;
  /** Canonical link endpoints and bow so sparks follow the exact rendered path. */
  a: string;
  b: string;
  bow: number;
  reverse: boolean;
  /** Destination session ID whose node triggers a ripple + bubble on arrival. */
  toSessionId: string;
  color: string;
  startAt: number;
  duration: number;
  message: OrchestratorMessageRecord;
  /** Reduced-motion mode draws a plain dot without beam or tail. */
  simple: boolean;
};

type SparkLayerProps = {
  sparks: SparkItem[];
  rects: Record<string, Point>;
  onArrive: (spark: SparkItem) => void;
};

const TAIL_DOTS = 9;
const TAIL_SPAN = 0.22;

const easeInOutCubic = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

export function SparkLayer({ sparks, rects, onArrive }: SparkLayerProps) {
  const glowId = `orchestrator-spark-glow-${useId().replace(/:/g, "")}`;
  const [now, setNow] = useState(() => performance.now());
  const sparksRef = useRef(sparks);
  sparksRef.current = sparks;
  const arriveRef = useRef(onArrive);
  arriveRef.current = onArrive;
  const landedRef = useRef(new Set<string>());

  const active = sparks.length > 0;

  useEffect(() => {
    if (!active) return;
    let frame = 0;
    const tick = () => {
      const t = performance.now();
      setNow(t);
      for (const spark of sparksRef.current) {
        if (landedRef.current.has(spark.id)) continue;
        if (t >= spark.startAt + spark.duration) {
          landedRef.current.add(spark.id);
          arriveRef.current(spark);
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [active]);

  if (!active) return null;

  return (
    <svg
      width={1}
      height={1}
      overflow="visible"
      className="pointer-events-none absolute left-0 top-0"
      aria-hidden="true"
    >
      <defs>
        <filter
          id={glowId}
          filterUnits="userSpaceOnUse"
          x={-20000}
          y={-20000}
          width={40000}
          height={40000}
        >
          <feGaussianBlur stdDeviation="3.2" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {sparks.map((spark) => {
        const from = rects[spark.a];
        const to = rects[spark.b];
        if (!from || !to || now < spark.startAt) return null;

        const raw = Math.min(1, (now - spark.startAt) / spark.duration);
        const progress = easeInOutCubic(raw);
        const cubic = cubicBetween(from, to, spark.bow);
        const sample = (t: number) => pointAt(cubic, spark.reverse ? 1 - t : t);
        const head = sample(progress);
        const beamOpacity = Math.sin(Math.PI * raw);

        if (spark.simple) {
          return (
            <circle
              key={spark.id}
              cx={head.x}
              cy={head.y}
              r={3.5}
              style={{ fill: spark.color }}
            />
          );
        }

        return (
          <g key={spark.id}>
            <path
              d={cubic.d}
              fill="none"
              strokeLinecap="round"
              filter={`url(#${glowId})`}
              style={{
                stroke: spark.color,
                strokeWidth: 2,
                opacity: beamOpacity * 0.55,
              }}
            />
            {Array.from({ length: TAIL_DOTS }, (_, idx) => {
              const t = progress - (TAIL_SPAN * (TAIL_DOTS - idx)) / TAIL_DOTS;
              if (t <= 0) return null;
              const p = sample(t);
              const f = (idx + 1) / TAIL_DOTS;
              return (
                <circle
                  key={idx}
                  cx={p.x}
                  cy={p.y}
                  r={0.8 + f * 2.4}
                  style={{ fill: spark.color, opacity: f * 0.75 }}
                />
              );
            })}
            <circle
              cx={head.x}
              cy={head.y}
              r={7}
              filter={`url(#${glowId})`}
              style={{ fill: spark.color, opacity: 0.45 }}
            />
            <circle
              cx={head.x}
              cy={head.y}
              r={3.4}
              style={{ fill: `color-mix(in oklab, ${spark.color} 35%, white)` }}
            />
          </g>
        );
      })}
    </svg>
  );
}

export default SparkLayer;
