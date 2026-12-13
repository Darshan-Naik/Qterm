import { nestingGuides } from "./treeGeometry";

/**
 * Tree lines for one nested row: ancestors' pass-through lines, its own line
 * and the elbow into the row. Spans rather than pseudo-elements, since every
 * position depends on depth.
 */
export function SessionNestingGuides({
  depth,
  trail,
  hasDisclosure,
}: {
  depth: number;
  trail: readonly boolean[];
  hasDisclosure: boolean;
}) {
  if (depth <= 0) return null;
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0">
      {nestingGuides(depth, trail, hasDisclosure).map((seg, i) =>
        seg.kind === "elbow" ? (
          <span
            key={i}
            className="absolute h-px bg-border/60"
            style={{ left: seg.left, top: seg.top, width: seg.width }}
          />
        ) : (
          <span
            key={i}
            className="absolute w-px bg-border/60"
            style={{ left: seg.left, top: seg.top, height: seg.height }}
          />
        )
      )}
    </span>
  );
}
