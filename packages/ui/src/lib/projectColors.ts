/** Fixed project rail palette. New projects walk it in order. */
export const PROJECT_COLORS = [
  "#f87171",
  "#fbbf24",
  "#34d399",
  "#60a5fa",
  "#a78bfa",
  "#f472b6",
  "#94a3b8",
  "#fb923c",
  "#facc15",
  "#a3e635",
  "#4ade80",
  "#2dd4bf",
  "#22d3ee",
  "#38bdf8",
  "#818cf8",
  "#c084fc",
  "#e879f9",
  "#fb7185",
  "#d6a56c",
  "#a8a29e",
] as const;

export function projectAccent(color?: string): string {
  if (color && /^#[0-9a-fA-F]{6}$/.test(color)) return color;
  return "#94a3b8";
}

/**
 * A project's, bot's or person's own colour, as text: as it is on a dark theme,
 * deepened on a light one until it can be read. Dots and fills keep the colour.
 */
export const inkOf = (color: string): string => `color-mix(in oklab, ${color}, var(--foreground) var(--ink-mix))`;
