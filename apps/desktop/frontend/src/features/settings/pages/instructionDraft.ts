export type SentDraft = { raw: string; trimmed: string };

/**
 * Decides what a self-saving text box should show when its saved `value` prop
 * updates from outside: take `next` only when the user hasn't typed since
 * `prev`, or when our own last save echoes back untouched.
 */
export function resolveDraftOnPropChange(
  draft: string,
  prev: string,
  next: string,
  sent: SentDraft | null,
): { draft: string; sent: SentDraft | null } {
  if (next === prev) return { draft, sent };
  if (draft === prev || (sent !== null && next === sent.trimmed && draft === sent.raw)) {
    return { draft: next, sent: null };
  }
  return { draft, sent };
}
