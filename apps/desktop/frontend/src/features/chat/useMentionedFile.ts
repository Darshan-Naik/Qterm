import { useEffect, useState } from "react";
import { ResolveMentionedFiles } from "../../../wailsjs/go/main/App";

/** A "no such file" is asked again after a while: the agent may be about to make it. */
const MISSING_TTL_MS = 10_000;
const MAX_KEPT = 4_000;
/** As many as are answered in one call. */
const BATCH = 64;

type Answer = { abs: string | null; at: number };
const answers = new Map<string, Answer>();
const asked = new Map<string, Promise<string | null>>();
let waiting: Array<{ cwd: string; path: string; done: (abs: string | null) => void }> = [];

const keyOf = (cwd: string, path: string) => `${cwd}\0${path}`;

function known(cwd: string, path: string): string | null | undefined {
  const hit = answers.get(keyOf(cwd, path));
  if (!hit || (hit.abs === null && Date.now() - hit.at > MISSING_TTL_MS)) return undefined;
  return hit.abs;
}

/** Names asked for in one go are looked up in one call. */
function flush() {
  const byFolder = new Map<string, typeof waiting>();
  for (const ask of waiting) byFolder.set(ask.cwd, [...(byFolder.get(ask.cwd) ?? []), ask]);
  waiting = [];
  if (answers.size > MAX_KEPT) answers.clear();
  for (const [cwd, asks] of byFolder) {
    for (let i = 0; i < asks.length; i += BATCH) {
      const batch = asks.slice(i, i + BATCH);
      void ResolveMentionedFiles(cwd, batch.map((ask) => ask.path))
        .catch(() => null)
        .then((found) =>
          batch.forEach(({ path, done }, n) => {
            const abs = found?.[n] || null;
            answers.set(keyOf(cwd, path), { abs, at: Date.now() });
            asked.delete(keyOf(cwd, path));
            done(abs);
          })
        );
    }
  }
}

/** Where the file an agent named is: as it wrote it, or the project's one file that ends that way. */
export function findMentionedFile(cwd: string, path: string): Promise<string | null> {
  const hit = known(cwd, path);
  if (hit !== undefined) return Promise.resolve(hit);
  const key = keyOf(cwd, path);
  let ask = asked.get(key);
  if (!ask) {
    ask = new Promise((done) => {
      if (waiting.length === 0) queueMicrotask(flush);
      waiting.push({ cwd, path, done });
    });
    asked.set(key, ask);
  }
  return ask;
}

/** findMentionedFile for what is being drawn: null until it is known to be a file. */
export function useMentionedFile(cwd: string, path: string | null): string | null {
  const [found, setFound] = useState<{ key: string; abs: string | null } | null>(null);
  const key = path === null ? "" : keyOf(cwd, path);
  useEffect(() => {
    if (path === null) return;
    let alive = true;
    void findMentionedFile(cwd, path).then((abs) => {
      if (alive) setFound({ key, abs });
    });
    return () => {
      alive = false;
    };
  }, [cwd, path, key]);
  if (path === null) return null;
  return found?.key === key ? found.abs : (known(cwd, path) ?? null);
}
