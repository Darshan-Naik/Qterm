import { cn } from "@/lib/utils";
import { nestingGuides, TREE_LINE_CLASS, type GuideSegment } from "./treeGeometry";

/**
 * Tree lines for one nested row: ancestors' pass-through lines, its own line
 * and the elbow into the row. Spans rather than pseudo-elements, since every
 * position depends on depth.
 */
export function SessionNestingGuides({
  depth,
  trail,
  hasDisclosure,
  trunkElbow,
}: {
  depth: number;
  trail: readonly boolean[];
  hasDisclosure: boolean;
  /** Elbow from the project or worktree spine into this root row. */
  trunkElbow?: { left: number; width: number } | null;
}) {
  const nested = depth > 0 ? nestingGuides(depth, trail, hasDisclosure) : [];
  if (nested.length === 0 && !trunkElbow) return null;
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0">
      {trunkElbow ? (
        <span
          className={cn("absolute h-px", TREE_LINE_CLASS)}
          style={{ left: trunkElbow.left, top: "50%", width: trunkElbow.width }}
        />
      ) : null}
      {nested.map((seg, i) => (
        <GuideSpan key={i} seg={seg} />
      ))}
    </span>
  );
}

function GuideSpan({ seg }: { seg: GuideSegment }) {
  if (seg.kind === "elbow") {
    return (
      <span
        className={cn("absolute h-px", TREE_LINE_CLASS)}
        style={{ left: seg.left, top: seg.top, width: seg.width }}
      />
    );
  }
  return (
    <span
      className={cn("absolute w-px", TREE_LINE_CLASS)}
      style={{ left: seg.left, top: seg.top, height: seg.height }}
    />
  );
}
