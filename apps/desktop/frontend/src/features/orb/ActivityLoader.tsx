import type { ReactNode } from "react";
import { LOADER_MOTION, type ActivityState } from "./activityState";
import "./activityLoader.css";

const R = 7;
const LENGTH = 2 * Math.PI * R;
const track = (opacity: number) => <circle cx="10" cy="10" r={R} opacity={opacity} />;
/** Part of the ring, as fractions of the way round it. */
const arc = (length: number, from = 0) => (
  <circle
    cx="10"
    cy="10"
    r={R}
    strokeDasharray={`${length * LENGTH} ${LENGTH}`}
    strokeDashoffset={-from * LENGTH}
  />
);

/** A ring for every state, told apart by what is on it and how it moves, the way the orbs are. */
const ART: Record<ActivityState, ReactNode> = {
  idle: track(0.5),
  done: (
    <>
      {track(0.5)}
      <path d="m7 10.2 2.1 2.1 4-4.3" />
    </>
  ),
  waiting: (
    <>
      {track(0.6)}
      <circle cx="10" cy="10" r="2.6" fill="currentColor" stroke="none" />
    </>
  ),
  compacting: track(1),
  using: (
    <circle cx="10" cy="10" r={R} strokeLinecap="butt" strokeDasharray={`${LENGTH / 16} ${LENGTH / 16}`} />
  ),
  // Helpers out: two of them.
  working: (
    <>
      {track(0.25)}
      {arc(0.2)}
      {arc(0.2, 0.5)}
    </>
  ),
  searching: (
    <>
      {track(0.35)}
      <circle cx="10" cy={10 - R} r="2.2" fill="currentColor" stroke="none" />
    </>
  ),
  connecting: (
    <>
      {track(0.25)}
      {arc(0.3)}
    </>
  ),
};

/**
 * The simple alternative to the orbs: the same states, sizes and colours, moved
 * by CSS alone. Use AgentOrb, which picks between them.
 */
export function ActivityLoader({ state, size, label }: { state: ActivityState; size: number; label?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="activity-loader"
      data-motion-kind={LOADER_MOTION[state]}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      {ART[state]}
    </svg>
  );
}
