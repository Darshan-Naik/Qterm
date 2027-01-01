import { transitionIn, VT_KEY_ATTR } from "@/lib/viewTransition";

const BODY = "handover-body";
const BOX = "handover-box";

const mark = (el: Element | null | undefined, key: string) => el?.setAttribute(VT_KEY_ATTR, key);

/**
 * Puts what the New tab made in its place in one movement: the box typed in glides to
 * where the chat's own is, and the rest cross-fades. The marks are there only for
 * that, so other movements in the workspace leave the chat in one piece.
 */
export async function handOver(update: () => void, sessionId?: string): Promise<void> {
  const from = document.querySelector<HTMLElement>("[data-new-chat]");
  if (!from) {
    update();
    return;
  }
  mark(from.closest("[data-pane-body]") ?? from, BODY);
  mark(from.querySelector("[data-composer]"), BOX);

  const paneId = from.closest<HTMLElement>("[data-pane-id]")?.dataset.paneId;
  // Its place: that pane, or the first one there is where no tab was open.
  const place = () => document.querySelector(`${paneId ? `[data-pane-id="${paneId}"] ` : ""}[data-pane-body]`);
  const arrived = () => {
    const body = place();
    if (!body || body.querySelector("[data-new-chat]")) return false;
    mark(body, BODY);
    const panel = sessionId ? body.querySelector(`[data-chat="panel"][data-session-id="${CSS.escape(sessionId)}"]`) : null;
    mark(panel?.querySelector("[data-composer]"), BOX);
    return body.childElementCount > 0;
  };
  await transitionIn(document.querySelector<HTMLElement>('[data-region="workspace"]'), update, { ready: arrived });
  for (const el of document.querySelectorAll(`[${VT_KEY_ATTR}="${BODY}"], [${VT_KEY_ATTR}="${BOX}"]`)) {
    el.removeAttribute(VT_KEY_ATTR);
  }
}
