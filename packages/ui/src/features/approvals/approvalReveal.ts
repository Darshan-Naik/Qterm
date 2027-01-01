// Remembers that the user clicked an approval notification or alert for a
// session, so its chat scrolls straight to the waiting card even if it mounts
// a frame later.

export const REVEAL_EXPIRY_MS = 5_000;
const REVEAL_EVENT = "qterm:reveal-approval";

let pending: { sessionId: string; until: number } | null = null;

/** Notes that a notification for `sessionId` was clicked, for its chat to consume once. */
export function noteApprovalReveal(sessionId: string, now = Date.now()): void {
  if (!sessionId) return;
  pending = { sessionId, until: now + REVEAL_EXPIRY_MS };
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent<string>(REVEAL_EVENT, { detail: sessionId }));
  }
}

/** Reports whether `sessionId` has an unexpired reveal pending, and clears it. */
export function consumeApprovalReveal(sessionId: string, now = Date.now()): boolean {
  if (!pending || pending.sessionId !== sessionId) return false;
  const fresh = now <= pending.until;
  pending = null;
  return fresh;
}

/** Subscribes to reveal requests for an already-mounted chat panel. */
export function onApprovalReveal(listener: (sessionId: string) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handle = (event: Event) => {
    const id = (event as CustomEvent<string>).detail;
    if (id) listener(id);
  };
  window.addEventListener(REVEAL_EVENT, handle);
  return () => window.removeEventListener(REVEAL_EVENT, handle);
}
