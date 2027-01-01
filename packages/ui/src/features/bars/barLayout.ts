// Where the title bar's and the bottom bar's movable items go: each item's own
// starting place, with what the user changed laid over it.

export type BarArea = "top-left" | "top-right" | "bottom-left" | "bottom-right";

/** What the user changed. Ids of items gone for now stay, so one that returns goes back where it was. */
export type BarLayout = {
  areas?: Partial<Record<BarArea, string[]>>;
  hidden?: string[];
};

export type BarAreas = Record<BarArea, string[]>;

export const BAR_AREAS: ReadonlyArray<{ area: BarArea; label: string }> = [
  { area: "top-left", label: "Title bar, left" },
  { area: "top-right", label: "Title bar, right" },
  { area: "bottom-left", label: "Bottom bar, left" },
  { area: "bottom-right", label: "Bottom bar, right" },
];

const strings = (raw: unknown): string[] =>
  Array.isArray(raw) ? raw.filter((id): id is string => typeof id === "string" && id !== "") : [];

/** The saved layout, or null when nothing was changed. */
export function sanitizeBarLayout(raw: unknown): BarLayout | null {
  if (!raw || typeof raw !== "object") return null;
  const { areas, hidden } = raw as { areas?: unknown; hidden?: unknown };
  const out: BarLayout = {};
  if (areas && typeof areas === "object") {
    for (const { area } of BAR_AREAS) {
      const ids = (areas as Record<string, unknown>)[area];
      if (Array.isArray(ids)) out.areas = { ...out.areas, [area]: strings(ids) };
    }
  }
  if (strings(hidden).length > 0) out.hidden = strings(hidden);
  return out.areas || out.hidden ? out : null;
}

/**
 * `defaults` is every item there is now, in its starting order. An area the
 * user arranged keeps their order; an item they never placed (one that is new
 * since) goes beside the neighbour it starts out next to.
 */
export function resolveBarAreas(
  defaults: ReadonlyArray<{ id: string; area: BarArea }>,
  layout: BarLayout | null
): BarAreas {
  const areas: BarAreas = { "top-left": [], "top-right": [], "bottom-left": [], "bottom-right": [] };
  const placed = new Set<string>();
  for (const { area } of BAR_AREAS) {
    for (const id of layout?.areas?.[area] ?? []) {
      if (placed.has(id)) continue;
      placed.add(id);
      areas[area].push(id);
    }
  }
  for (const { area } of BAR_AREAS) {
    const ids = areas[area];
    const siblings = defaults.filter((item) => item.area === area).map((item) => item.id);
    siblings.forEach((id, index) => {
      if (placed.has(id)) return;
      placed.add(id);
      const before = siblings.slice(0, index).reverse().find((other) => ids.includes(other));
      const after = siblings.slice(index + 1).find((other) => ids.includes(other));
      if (before) ids.splice(ids.indexOf(before) + 1, 0, id);
      else if (after) ids.splice(ids.indexOf(after), 0, id);
      else ids.push(id);
    });
  }
  return areas;
}

/**
 * Puts an item ahead of another one in an area, or at its end. Only the area
 * it lands in is written down: the rest keep following their defaults.
 */
export function placeBarItem(
  layout: BarLayout | null,
  areas: BarAreas,
  id: string,
  area: BarArea,
  beforeId: string | null
): BarLayout {
  if (beforeId === id) return layout ?? {};
  const stored = Object.fromEntries(
    Object.entries(layout?.areas ?? {}).map(([key, ids]) => [key, ids.filter((other) => other !== id)])
  );
  const target = areas[area].filter((other) => other !== id);
  const at = beforeId ? target.indexOf(beforeId) : -1;
  target.splice(at === -1 ? target.length : at, 0, id);
  return { ...layout, areas: { ...stored, [area]: target } };
}

export function setBarItemHidden(layout: BarLayout | null, id: string, hidden: boolean): BarLayout {
  const others = (layout?.hidden ?? []).filter((other) => other !== id);
  return { ...layout, hidden: hidden ? [...others, id] : others };
}

/** An item on screen, as the hit test sees it (viewport px). */
export type BarItemRect = { id: string; left: number; width: number };

/** The item a drop at `x` lands ahead of, or null for the end. Items that draw nothing are skipped. */
export function barItemAfter(x: number, items: ReadonlyArray<BarItemRect>): string | null {
  return items.find((item) => item.width > 0 && x < item.left + item.width / 2)?.id ?? null;
}
