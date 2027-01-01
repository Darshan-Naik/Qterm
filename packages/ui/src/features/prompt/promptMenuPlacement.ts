/** Over what is above the box, under it, or in the flow (a window or dialog that grows to fit). */
export type PromptMenuPlacement = "above" | "below" | "inline";

export const PLACEMENT: Record<PromptMenuPlacement, string> = {
  above: "absolute inset-x-0 bottom-full z-30 mb-2 max-h-64 shadow-menu",
  below: "absolute inset-x-0 top-full z-30 mt-1 max-h-64 shadow-menu",
  inline: "mt-1.5 max-h-48",
};
