import {
  createTextDocument,
  emptyDoc,
  isDirty,
  type DocRead,
  type DocState,
  type TextDocument,
} from "../../lib/textDocument.ts";
import { trackDocument } from "../../lib/trackDocument.ts";
import type { FileRead, WriteResult } from "./types.ts";

/** Text on its way to another window, with where its editor was left. */
export type TextDraft = { text: string; saved: string; version: string; view?: string };

/** The last read, and the last one that was text: a file that is gone still shows what is being edited. */
export type FileReads = { last: FileRead | null; text: FileRead | null };

export type OpenDocument = {
  /** Where the file is now: it can be renamed while open. */
  readonly absPath: string;
  readonly doc: TextDocument;
  readonly reads: () => FileReads;
  /** Hears of the text and of the reads alike. */
  readonly subscribe: (fn: () => void) => () => void;
  /** An editor shows it; call the result when it goes. */
  readonly hold: () => () => void;
};

export type ShelfOptions = {
  read: (absPath: string) => Promise<FileRead>;
  write: (absPath: string, text: string, expected: string) => Promise<WriteResult>;
  autoSaves: () => boolean;
  reveal: (absPath: string) => void;
  /** How the user knows the file. */
  shownAs: (absPath: string) => string;
  /** It is no longer kept here, under this path: it was let go, or renamed. */
  onGone: (absPath: string) => void;
};

type Entry = {
  absPath: string;
  open: OpenDocument;
  doc: TextDocument;
  holders: number;
  untrack: () => void;
  timer: ReturnType<typeof setTimeout> | undefined;
};

const AUTO_SAVE_MS = 800;
// Files left are kept for coming back to: they open at once, undo and all.
const KEPT = 30;
const KEPT_CHARS = 8 * 1024 * 1024;

const asDocRead = (read: FileRead): DocRead => {
  if (read.kind === "text") return { kind: "text", text: read.content ?? "", version: read.version ?? "" };
  if (read.kind !== "error") return { kind: "other", version: read.version ?? "" };
  return read.missing ? { kind: "missing" } : { kind: "unreadable", error: read.error || "Could not read file" };
};

/**
 * The files open in this window, by where they are on disk: one document each,
 * whatever shows it. Unsaved text outlives its editor (another tab in front, a
 * tab moved to another pane), until it is saved or the user lets it go.
 */
export class DocumentShelf {
  private readonly entries = new Map<string, Entry>();
  private readonly options: ShelfOptions;

  constructor(options: ShelfOptions) {
    this.options = options;
  }

  has(absPath: string): boolean {
    return this.entries.has(absPath);
  }

  /** The document of a file, made when there is none yet. Reading it is the caller's. */
  open(absPath: string): OpenDocument {
    const kept = this.entries.get(absPath);
    if (kept) {
      // Last used goes last, so it is the last to be let go.
      this.entries.delete(absPath);
      this.entries.set(absPath, kept);
      return kept.open;
    }
    return this.add(absPath, emptyDoc()).open;
  }

  /** What a file holds that isn't on disk; undefined when nothing. */
  unsavedText(absPath: string): string | undefined {
    const state = this.entries.get(absPath)?.doc.getSnapshot();
    return state && isDirty(state) ? state.text : undefined;
  }

  /** Whether its text is only here: unsaved, or its file is gone. */
  isOnlyCopy(absPath: string): boolean {
    const state = this.entries.get(absPath)?.doc.getSnapshot();
    return !!state && (isDirty(state) || state.disk.kind === "missing");
  }

  draftOf(absPath: string): TextDraft | null {
    const state = this.entries.get(absPath)?.doc.getSnapshot();
    return state?.loaded ? { text: state.text, saved: state.saved, version: state.version } : null;
  }

  receive(absPath: string, { text, saved, version }: TextDraft) {
    this.drop(absPath);
    this.add(absPath, { ...emptyDoc(), loaded: true, text, saved, version });
  }

  /** Forgets a file: its text went to another window, or it was deleted. */
  drop(absPath: string) {
    const entry = this.entries.get(absPath);
    if (!entry) return;
    entry.doc.release();
    this.forget(entry);
  }

  /** Its tab was closed, with anything unsaved in it dealt with. */
  closed(absPath: string) {
    const entry = this.entries.get(absPath);
    // Text of a file that is gone was kept for its tab alone.
    if (entry && entry.doc.getSnapshot().disk.kind === "missing" && this.unsavedText(absPath) === undefined) {
      this.forget(entry);
    }
  }

  /** A file, or everything under a folder, has a new path. */
  move(from: string, to: string) {
    for (const [path, entry] of [...this.entries]) {
      if (path !== from && !path.startsWith(`${from}/`)) continue;
      const next = to + path.slice(from.length);
      this.drop(next);
      this.entries.delete(path);
      entry.untrack();
      entry.absPath = next;
      this.entries.set(next, entry);
      entry.untrack = this.track(entry);
      this.options.onGone(path);
    }
  }

  /** Auto save was turned on: what is unsaved already is covered too. */
  autoSaveAll() {
    for (const entry of this.entries.values()) this.autoSaveSoon(entry);
  }

  private add(absPath: string, initial: DocState): Entry {
    const listeners = new Set<() => void>();
    const tell = () => {
      for (const fn of [...listeners]) fn();
    };
    let reads: FileReads = { last: null, text: null };
    const setReads = (next: FileReads) => {
      reads = next;
      tell();
    };
    const doc = createTextDocument(
      {
        read: async () => {
          const read = await this.options.read(entry.absPath);
          const same = read.kind === "text" && reads.last?.kind === "text" && reads.last.version === read.version;
          if (!same) setReads({ last: read, text: read.kind === "text" ? read : reads.text });
          return asDocRead(read);
        },
        write: async (text, expected) => {
          const res = await this.options.write(entry.absPath, text, expected);
          if (!res.ok) {
            const reason = res.reason === "changed" || res.reason === "missing" ? res.reason : undefined;
            return { ok: false, error: res.error || "Could not save", reason };
          }
          const { size, mtimeMs, version = "" } = res;
          const read: FileRead = { path: entry.absPath, kind: "text", content: text, size, mtimeMs, version };
          setReads({ last: read, text: read });
          return { ok: true, version };
        },
      },
      initial,
    );
    const entry: Entry = {
      absPath,
      doc,
      holders: 0,
      untrack: () => undefined,
      timer: undefined,
      open: {
        get absPath() {
          return entry.absPath;
        },
        doc,
        reads: () => reads,
        subscribe: (fn) => {
          listeners.add(fn);
          return () => {
            listeners.delete(fn);
          };
        },
        hold: () => {
          entry.holders += 1;
          let held = true;
          return () => {
            if (!held) return;
            held = false;
            entry.holders -= 1;
            if (entry.holders === 0) this.left(entry);
          };
        },
      },
    };
    this.entries.set(absPath, entry);
    entry.untrack = this.track(entry);
    let { text, disk } = doc.getSnapshot();
    doc.subscribe(() => {
      const now = doc.getSnapshot();
      if (now.text !== text || now.disk !== disk) this.autoSaveSoon(entry);
      ({ text, disk } = now);
      tell();
    });
    return entry;
  }

  private track(entry: Entry): () => void {
    const { absPath, doc } = entry;
    return trackDocument(doc, {
      key: absPath,
      path: this.options.shownAs(absPath),
      autoSaves: this.options.autoSaves,
      reveal: () => this.options.reveal(absPath),
    });
  }

  private autoSaveSoon(entry: Entry) {
    clearTimeout(entry.timer);
    const state = entry.doc.getSnapshot();
    if (!isDirty(state) || state.disk.kind !== "same" || !this.options.autoSaves()) return;
    entry.timer = setTimeout(() => void entry.doc.save("auto"), AUTO_SAVE_MS);
  }

  /** Its last editor went. */
  private left(entry: Entry) {
    if (this.entries.get(entry.absPath) !== entry) return;
    if (this.options.autoSaves()) void entry.doc.save("auto");
    this.trim();
  }

  private trim() {
    const idle = [...this.entries.values()].filter((e) => e.holders === 0 && !this.isOnlyCopy(e.absPath));
    let chars = idle.reduce((sum, e) => sum + e.doc.getSnapshot().text.length, 0);
    let count = idle.length;
    for (const entry of idle) {
      if (count <= KEPT && chars <= KEPT_CHARS) return;
      count -= 1;
      chars -= entry.doc.getSnapshot().text.length;
      this.forget(entry);
    }
  }

  private forget(entry: Entry) {
    if (this.entries.get(entry.absPath) !== entry) return;
    clearTimeout(entry.timer);
    this.entries.delete(entry.absPath);
    entry.untrack();
    this.options.onGone(entry.absPath);
  }
}
