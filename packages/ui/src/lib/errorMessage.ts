/** Extract a readable message from any thrown value, falling back cleanly. */
export function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim()) return err.message;
  if (typeof err === "object" && err !== null && "message" in err) {
    const msg = String((err as { message?: unknown }).message ?? "").trim();
    if (msg) return msg;
  }
  if (typeof err === "string" && err.trim()) return err.trim();
  return fallback;
}
