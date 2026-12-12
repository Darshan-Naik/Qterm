import type { IBufferRange, IDisposable, ILink, Terminal } from "@xterm/xterm";
import { toast } from "sonner";
import { uiStore } from "@/store/store";
import { openFileViewer } from "@/features/files/open";
import { FsResolveExisting, OpenInFinder, OpenInIDE } from "../../../wailsjs/go/main/App";
import { findPathCandidates, ownerOf } from "./filePathLinks";

// File paths in terminal output become links once the file is known to
// exist (resolved against the session's folder), so version numbers and
// the `a/` side of a diff stay plain text. xterm asks for links only when
// the pointer is over a line, so nothing here runs per PTY chunk.
//
// Click opens the file in the app at the line; Cmd-click (Ctrl elsewhere)
// opens it in the default editor as before.

const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
// Trust an exists/doesn't answer this long: scripts create and delete files
// while their output is on screen.
const CACHE_TTL_MS = 5000;
const CACHE_MAX = 2000;
const resolved = new Map<string, { abs: string | null; at: number }>();
const inflight = new Map<string, Promise<string | null>>();

const keyOf = (cwd: string, path: string) => `${cwd}\0${path}`;

/** Resolve a line's paths in one call; cached and shared with concurrent hovers. */
async function resolveAll(cwd: string, paths: string[]): Promise<Array<string | null>> {
  const now = Date.now();
  const missing: string[] = [];
  for (const p of paths) {
    const key = keyOf(cwd, p);
    const hit = resolved.get(key);
    if ((!hit || now - hit.at > CACHE_TTL_MS) && !inflight.has(key) && !missing.includes(p)) missing.push(p);
  }
  if (missing.length > 0) {
    const batch = FsResolveExisting(cwd, missing).then(
      (answers) => answers || [],
      () => [] as string[],
    );
    missing.forEach((p, i) => {
      const key = keyOf(cwd, p);
      const one = batch.then((answers) => {
        const abs = answers[i] || null;
        if (resolved.size > CACHE_MAX) resolved.clear();
        resolved.set(key, { abs, at: Date.now() });
        inflight.delete(key);
        return abs;
      });
      inflight.set(key, one);
    });
  }
  return Promise.all(
    paths.map((p) => {
      const key = keyOf(cwd, p);
      return inflight.get(key) ?? Promise.resolve(resolved.get(key)?.abs ?? null);
    }),
  );
}

/** Open an absolute file in the viewer, in the project that owns it when there is one. */
export function openFileInApp(abs: string, line?: number) {
  const owner = ownerOf(abs, uiStore.get().projects);
  openFileViewer({
    projectId: owner ? owner.project.id : null,
    path: owner ? owner.rel : abs,
    revealLine: line,
    revealToken: Date.now(),
  });
}

/** The default editor (Settings), falling back to the OS app for the file. */
export async function openFileExternally(path: string): Promise<void> {
  try {
    await OpenInIDE(path);
  } catch {
    try {
      await OpenInFinder(path);
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Could not open file"));
    }
  }
}

/** Activation shared by path links and OSC 8 file links. */
export function activateFileLink(event: MouseEvent, abs: string, line?: number) {
  const external = IS_MAC ? event.metaKey : event.ctrlKey;
  if (external) void openFileExternally(abs);
  else openFileInApp(abs, line);
}

// The logical line around row `y` (1-based): a long path wraps across rows.
function readLogicalLine(terminal: Terminal, y: number): { text: string; firstRow: number } | null {
  const buffer = terminal.buffer.active;
  let first = y - 1;
  while (first > 0 && buffer.getLine(first)?.isWrapped) first--;
  let last = y - 1;
  while (buffer.getLine(last + 1)?.isWrapped) last++;
  let text = "";
  for (let row = first; row <= last; row++) {
    const line = buffer.getLine(row);
    if (!line) return null;
    // Untrimmed except the last row, so a string index maps onto a cell.
    text += line.translateToString(row === last, 0, terminal.cols);
  }
  return { text, firstRow: first };
}

export function registerFileLinks(terminal: Terminal, getCwd: () => string): IDisposable {
  return terminal.registerLinkProvider({
    provideLinks: (y, callback) => {
      const logical = readLogicalLine(terminal, y);
      const candidates = logical ? findPathCandidates(logical.text) : [];
      if (!logical || candidates.length === 0) {
        callback(undefined);
        return;
      }
      const cols = terminal.cols;
      const toCell = (index: number) => ({ x: (index % cols) + 1, y: logical.firstRow + Math.floor(index / cols) + 1 });
      void resolveAll(
        getCwd(),
        candidates.map((c) => c.path),
      ).then((answers) => {
        const links: ILink[] = [];
        candidates.forEach((c, i) => {
          const abs = answers[i];
          if (!abs) return;
          const range: IBufferRange = { start: toCell(c.start), end: toCell(c.end - 1) };
          if (range.start.y > y || range.end.y < y) return;
          links.push({
            range,
            text: logical.text.slice(c.start, c.end),
            decorations: { underline: true, pointerCursor: true },
            activate: (event) => activateFileLink(event, abs, c.line),
          });
        });
        callback(links.length > 0 ? links : undefined);
      });
    },
  });
}
