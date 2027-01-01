/**
 * What is typed into terminals, kept in order: one call at a time for each, and
 * what comes meanwhile goes together in the next. The first key never waits.
 */
export function createInputQueue(write: (sessionId: string, bytes: Uint8Array) => Promise<unknown>) {
  // A session is in here while a call of its is under way, with what waits.
  const waiting = new Map<string, Uint8Array[]>();

  const run = async (sessionId: string, first: Uint8Array) => {
    let next: Uint8Array | null = first;
    while (next) {
      // A shell that is gone takes no input; there is nobody to tell.
      await write(sessionId, next).catch(() => undefined);
      const held: Uint8Array[] = waiting.get(sessionId) ?? [];
      next = held.length ? join(held) : null;
      if (next) waiting.set(sessionId, []);
      else waiting.delete(sessionId);
    }
  };

  return {
    send(sessionId: string, bytes: Uint8Array) {
      const held = waiting.get(sessionId);
      if (held) {
        held.push(bytes);
        return;
      }
      waiting.set(sessionId, []);
      void run(sessionId, bytes);
    },
  };
}

function join(parts: readonly Uint8Array[]): Uint8Array {
  if (parts.length === 1) return parts[0];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
