// Finds file paths in a line of terminal output: a script's
// `src/app.ts:12:5`, a stack frame's `/Users/me/x/index.js:40`, tsc's
// `foo.ts(3,7)`, `~/notes.md`. Pure; the link provider decides which of
// them name real files.

export type PathCandidate = {
  /** Offsets in the line, end exclusive. */
  start: number;
  end: number;
  path: string;
  line?: number;
  column?: number;
};

// Optional file://, an optional root (/, ~/, ./, ../), segments, then an
// optional :line[:col] or (line,col). Ends on a word character so trailing
// punctuation (`foo.ts.`, `bar.js,`) stays out.
const PATH_RE =
  /(?:file:\/\/)?(?:~\/|\.{1,2}\/|\/)?(?:[\w@.+%-]+\/)*[\w@.+%-]*[\w@+-](?::(\d+)(?::(\d+))?|\((\d+)(?:,\s*(\d+))?\))?/g;
// Other schemes' URLs belong to the web links; blank them first so their
// path parts aren't read as files.
const URL_RE = /\b(?!file:)[a-z][\w+.-]*:\/\/\S+/gi;
// A bare word (no slash) needs an extension with a letter to be worth a
// look: `README.md` yes, `1.2.3` and `hello` no. (`e.g` gets a look and
// simply doesn't resolve.)
const HAS_EXTENSION = /\.[A-Za-z][\w-]{0,9}$/;

export const MAX_CANDIDATES = 32;

export function findPathCandidates(text: string): PathCandidate[] {
  const masked = text.replace(URL_RE, (m) => " ".repeat(m.length));
  const out: PathCandidate[] = [];
  for (const match of masked.matchAll(PATH_RE)) {
    const full = match[0];
    const start = match.index ?? 0;
    // Whole tokens only: a match starting inside a longer word is a fragment.
    if (start > 0 && /[\w@.+%/-]/.test(masked[start - 1])) continue;
    const lineStr = match[1] ?? match[3];
    const colStr = match[2] ?? match[4];
    const suffixAt = lineStr ? full.search(/(?::\d+(?::\d+)?|\(\d+(?:,\s*\d+)?\))$/) : -1;
    let path = suffixAt >= 0 ? full.slice(0, suffixAt) : full;
    if (path.startsWith("file://")) {
      try {
        path = decodeURI(path.slice("file://".length));
      } catch {
        continue;
      }
    }
    if (!path.includes("/") && !HAS_EXTENSION.test(path)) continue;
    if (path === "/" || path === "~/" || /^\.{1,2}\/$/.test(path)) continue;
    out.push({
      start,
      end: start + full.length,
      path,
      line: lineStr ? Number(lineStr) : undefined,
      column: colStr ? Number(colStr) : undefined,
    });
    if (out.length >= MAX_CANDIDATES) break;
  }
  return out;
}

/** The project that owns an absolute path: the deepest root wins (a worktree over its repo). */
export function ownerOf<T extends { path: string }>(abs: string, projects: readonly T[]): { project: T; rel: string } | null {
  let best: { project: T; rel: string; len: number } | null = null;
  for (const project of projects) {
    if (!project.path) continue;
    const root = project.path.endsWith("/") ? project.path : `${project.path}/`;
    if (abs.startsWith(root) && (!best || root.length > best.len)) {
      best = { project, rel: abs.slice(root.length), len: root.length };
    }
  }
  return best ? { project: best.project, rel: best.rel } : null;
}
