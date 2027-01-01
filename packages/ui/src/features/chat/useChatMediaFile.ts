import { useEffect, useState } from "react";
import { ChatMediaFiles } from "../../../wailsjs/go/main/App";

/** A "not there" is asked again after a while: the agent may be about to make the file. */
const MISSING_TTL_MS = 10_000;
const MAX_KEPT = 2_000;

type Answer = { url: string | null; at: number };
const answers = new Map<string, Answer>();
let waiting = new Map<string, Array<(url: string | null) => void>>();

const keyOf = (sessionId: string, path: string) => `${sessionId}\0${path}`;

/** Paths asked for in one go are looked up in one call. */
function lookUp(sessionId: string, path: string): Promise<string | null> {
  return new Promise((resolve) => {
    if (waiting.size === 0) queueMicrotask(flush);
    const key = keyOf(sessionId, path);
    waiting.set(key, [...(waiting.get(key) ?? []), resolve]);
  });
}

function flush() {
  const batch = waiting;
  waiting = new Map();
  const bySession = new Map<string, string[]>();
  for (const key of batch.keys()) {
    const [sessionId, path] = key.split("\0");
    bySession.set(sessionId, [...(bySession.get(sessionId) ?? []), path]);
  }
  for (const [sessionId, paths] of bySession) {
    void ChatMediaFiles(sessionId, paths)
      .catch(() => [])
      .then((files) => {
        if (answers.size > MAX_KEPT) answers.clear();
        paths.forEach((path, i) => {
          const url = files?.[i]?.url || null;
          answers.set(keyOf(sessionId, path), { url, at: Date.now() });
          batch.get(keyOf(sessionId, path))?.forEach((resolve) => resolve(url));
        });
      });
  }
}

function known(sessionId: string, path: string): string | null | undefined {
  const hit = answers.get(keyOf(sessionId, path));
  if (!hit || (hit.url === null && Date.now() - hit.at > MISSING_TTL_MS)) return undefined;
  return hit.url;
}

/**
 * Where to load a picture, video or sound on disk from. Undefined while it is
 * being looked for, null when it isn't there. It shows on what is known and
 * is checked again behind it, since the file may have been made afresh.
 */
export function useChatMediaFile(sessionId: string, path: string | null): string | null | undefined {
  const [url, setUrl] = useState(() => (path ? known(sessionId, path) : null));
  useEffect(() => {
    if (!path) {
      setUrl(null);
      return;
    }
    let alive = true;
    setUrl(known(sessionId, path));
    void lookUp(sessionId, path).then((next) => {
      if (alive) setUrl(next);
    });
    return () => {
      alive = false;
    };
  }, [sessionId, path]);
  return url;
}
