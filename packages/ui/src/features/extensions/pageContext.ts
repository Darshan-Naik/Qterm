export type ExtensionPageKind =
  | "titlebar"
  | "sidebar"
  | "panel"
  | "window"
  | "dialog"
  | "chat-block"
  | "chat-timeline";

export type ExtensionPageContext = {
  extensionId: string;
  /** Which of the extension's contributions the page is, as its manifest names it. */
  viewId: string;
  kind: ExtensionPageKind;
  params: Record<string, unknown>;
};

/**
 * What a page finds in `qterm.context`. The params are at the top level too,
 * with the few names pages were given before they had one shape.
 */
export function pageContext(page: ExtensionPageContext): Record<string, unknown> {
  const { viewId, kind, params } = page;
  const before: Record<string, unknown> =
    kind === "panel" || kind === "dialog" || kind === "window"
      ? { [kind]: viewId }
      : kind === "chat-block"
        ? { code: params.source }
        : {};
  return { ...before, ...params, ...page };
}

/** A point in a frame's page as one in the window, whatever the app's zoom draws the frame at. */
export function framePoint(
  at: { x: number; y: number },
  frame: { left: number; top: number; width: number },
  pageWidth: number,
): { x: number; y: number } {
  const scale = pageWidth > 0 ? frame.width / pageWidth : 1;
  return { x: frame.left + at.x * scale, y: frame.top + at.y * scale };
}
