import { cn } from "@/lib/utils";

/** The curve where the island meets the screen's top edge, on either side of it. */
export function NotchEar({ side, size }: { side: "left" | "right"; size: number }) {
  return (
    <svg
      viewBox="0 0 12 12"
      fill="none"
      aria-hidden
      className={cn("notch-morph pointer-events-none shrink-0", side === "left" ? "-mr-px" : "-ml-px -scale-x-100")}
      style={{ width: size, height: size }}
    >
      <path d="M 12 0 L 12 12 C 12 5.373 6.627 0 0 0 Z" fill="#000" />
    </svg>
  );
}
