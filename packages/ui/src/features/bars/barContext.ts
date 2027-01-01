import { createContext, use, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import type { BarArea, BarAreas } from "./barLayout";

export type BarItem = {
  id: string;
  title: string;
  icon: ReactNode;
  /** Where it starts out, before the user moves it. */
  area: BarArea;
  node: ReactNode;
  hidden: boolean;
  /** Its extension is holding it back for now; the user's choice still counts. */
  dormant?: boolean;
};

export type Bars = {
  items: ReadonlyMap<string, BarItem>;
  areas: BarAreas;
  onContextMenu: (event: MouseEvent<HTMLElement>) => void;
  onItemPointerDown: (event: PointerEvent<HTMLElement>, id: string) => void;
};

export const BarsContext = createContext<Bars | null>(null);

export function useBars(): Bars {
  const bars = use(BarsContext);
  if (!bars) throw new Error("useBars needs a BarsProvider");
  return bars;
}

export function shownBarItems({ items, areas }: Bars, area: BarArea): BarItem[] {
  return areas[area].flatMap((id) => {
    const item = items.get(id);
    return item && !item.hidden && !item.dormant ? [item] : [];
  });
}
