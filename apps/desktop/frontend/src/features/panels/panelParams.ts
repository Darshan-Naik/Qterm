/** Parse `?window=` secondary-window query params. */

export type PanelWindowKind = "review" | "diff" | "browser" | "session" | "tab" | "prompt";

export function readWindowKind(): PanelWindowKind | null {
  if (typeof window === "undefined") return null;
  const kind = new URLSearchParams(window.location.search).get("window");
  if (
    kind === "review" ||
    kind === "diff" ||
    kind === "browser" ||
    kind === "session" ||
    kind === "tab" ||
    kind === "prompt"
  ) {
    return kind;
  }
  return null;
}

export function readPanelParams(): Record<string, string> {
  if (typeof window === "undefined") return {};
  const q = new URLSearchParams(window.location.search);
  const out: Record<string, string> = {};
  q.forEach((value, key) => {
    if (key === "window") return;
    if (value) out[key] = value;
  });
  return out;
}
