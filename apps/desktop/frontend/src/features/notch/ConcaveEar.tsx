import { motion, type Transition } from "motion/react";

type ConcaveEarProps = {
  side: "left" | "right";
  size: number;
  transition: Transition;
};

/**
 * The concave shoulder beside the island's top corners, so it flows out of
 * the bezel. The body animates real width and height (never scale), so the
 * shoulders glide outward without stretching.
 */
export function ConcaveEar({ side, size, transition }: ConcaveEarProps) {
  return (
    <motion.svg
      animate={{ width: size, height: size }}
      transition={transition}
      viewBox="0 0 12 12"
      fill="none"
      aria-hidden
      className="pointer-events-none shrink-0"
      style={{
        transform: side === "right" ? "scaleX(-1)" : undefined,
        marginRight: side === "left" ? -1 : undefined,
        marginLeft: side === "right" ? -1 : undefined,
      }}
    >
      <path d="M 12 0 L 12 12 C 12 5.373 6.627 0 0 0 Z" fill="#000000" />
    </motion.svg>
  );
}
