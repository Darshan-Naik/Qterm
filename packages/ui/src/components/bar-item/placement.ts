import { createContext, use } from "react";

/** How a bar item's menu, popover and tooltip open: away from the bar it is in. */
export type BarPlacement = { side: "top" | "bottom"; align: "start" | "end" };

export const BarPlacementContext = createContext<BarPlacement>({ side: "bottom", align: "end" });

export const useBarPlacement = (): BarPlacement => use(BarPlacementContext);
