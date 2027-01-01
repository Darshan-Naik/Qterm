// Text being edited that lives somewhere else too: a file, an agent's memory, a
// bot's soul. Whoever else writes there (an agent, usually) does so while the
// user types, so this keeps the two apart: what is typed is never replaced by
// what was read, and never written over something the user hasn't seen.
//
// The decisions are the pure functions; createTextDocument runs them against
// something that can be read and written.

/** How things stand where the text lives, when that isn't as last read. */
export type DiskState =
  | { kind: "same" }
  /** Someone else's text is there now. Null when it is no longer text. */
  | { kind: "changed"; text: string | null; version: string }
  | { kind: "missing" }
  | { kind: "unreadable"; error: string };

export type DocState = {
  /** False until text has been read, and again when there is none to edit. */
  loaded: boolean;
  text: string;
  /** As last read or written, and which version that was: "" when nothing is there yet. */
  saved: string;
  version: string;
  disk: DiskState;
};

export type DocRead =
  | { kind: "text"; text: string; version: string }
  | { kind: "missing" }
  /** There, but not text. */
  | { kind: "other"; version: string }
  | { kind: "unreadable"; error: string };

export type DocWrite =
  | { ok: true; version: string }
  /** With a reason, someone else got there first and nothing was written. */
  | { ok: false; error: string; reason?: "changed" | "missing" };

/** "auto" is a save nobody asked for; "mine" puts the user's text over the other one they were shown. */
export type SaveIntent = "save" | "auto" | "mine";

const SAME: DiskState = { kind: "same" };

export const emptyDoc = (): DocState => ({ loaded: false, text: "", saved: "", version: "", disk: SAME });

export const isDirty = (doc: DocState): boolean => doc.loaded && doc.text !== doc.saved;

/** What was just read, taken in. The same object when nothing changed. */
export function takeRead(doc: DocState, read: DocRead): DocState {
  if (read.kind === "text") {
    const { text, version } = read;
    if (doc.loaded && version === doc.version) return doc.disk.kind === "same" ? doc : { ...doc, disk: SAME };
    if (!isDirty(doc) || text === doc.text) return { loaded: true, text, saved: text, version, disk: SAME };
    if (doc.disk.kind === "changed" && doc.disk.version === version) return doc;
    return { ...doc, disk: { kind: "changed", text, version } };
  }
  if (!doc.loaded) return doc;
  // The text stays, typed in or not: it may be the only copy left.
  if (read.kind === "missing") return doc.disk.kind === "missing" ? doc : { ...doc, disk: { kind: "missing" } };
  if (!isDirty(doc)) return emptyDoc();
  if (read.kind === "other") {
    if (doc.disk.kind === "changed" && doc.disk.version === read.version) return doc;
    return { ...doc, disk: { kind: "changed", text: null, version: read.version } };
  }
  if (doc.disk.kind === "unreadable" && doc.disk.error === read.error) return doc;
  return { ...doc, disk: { kind: "unreadable", error: read.error } };
}

/** The version a save may be written over, or null when it isn't to be written. */
export function saveOver(doc: DocState, intent: SaveIntent): string | null {
  if (!doc.loaded) return null;
  // Bringing a file back is the user's to say.
  if (doc.disk.kind === "missing") return intent === "auto" ? null : "";
  if (!isDirty(doc)) return null;
  if (doc.disk.kind === "changed" && intent === "mine") return doc.disk.version;
  if (doc.disk.kind !== "same" && intent === "auto") return null;
  return doc.version;
}

export const afterWrite = (doc: DocState, written: string, version: string): DocState => ({
  ...doc,
  saved: written,
  version,
  disk: SAME,
});

export const revertDoc = (doc: DocState): DocState => ({ ...doc, text: doc.saved });

export function takeTheirs(doc: DocState): DocState {
  if (doc.disk.kind !== "changed") return doc;
  const { text, version } = doc.disk;
  // Not text any more: whatever shows it reads it afresh.
  if (text === null) return emptyDoc();
  return { loaded: true, text, saved: text, version, disk: SAME };
}

export type DocSnapshot = DocState & { saving: boolean; error: string | null };

export type DocIo = {
  read: () => Promise<DocRead>;
  write: (text: string, expected: string) => Promise<DocWrite>;
};

export type TextDocument = ReturnType<typeof createTextDocument>;

export function createTextDocument(io: DocIo, initial: DocState = emptyDoc()) {
  let snapshot: DocSnapshot = { ...initial, saving: false, error: null };
  const listeners = new Set<() => void>();
  // Counts writes: a read that was under way during one may hold what was
  // there before it.
  let writes = 0;
  let queue: Promise<unknown> = Promise.resolve();
  let released = false;

  const patch = (next: Partial<DocSnapshot>) => {
    const keys = Object.keys(next) as (keyof DocSnapshot)[];
    if (keys.every((key) => snapshot[key] === next[key])) return;
    snapshot = { ...snapshot, ...next };
    for (const fn of [...listeners]) fn();
  };

  const refresh = async (): Promise<void> => {
    const before = writes;
    const read = await io.read();
    if (before !== writes || snapshot.saving) return;
    // With nothing to show yet, why is all there is to say.
    const error = read.kind === "unreadable" && !snapshot.loaded ? read.error : null;
    patch({ ...takeRead(snapshot, read), ...(snapshot.loaded ? {} : { error }) });
  };

  const write = async (intent: SaveIntent): Promise<boolean> => {
    if (released) return false;
    const expected = saveOver(snapshot, intent);
    if (expected === null) return !isDirty(snapshot);
    const { text } = snapshot;
    patch({ saving: true, error: null });
    let result: DocWrite;
    try {
      result = await io.write(text, expected);
    } catch (e) {
      result = { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
    writes += 1;
    if (result.ok) {
      patch({ ...afterWrite(snapshot, text, result.version), saving: false });
      return true;
    }
    patch({ saving: false, error: result.reason ? null : result.error });
    // Shows what is there instead.
    if (result.reason) await refresh();
    return false;
  };

  return {
    getSnapshot: (): DocSnapshot => snapshot,
    subscribe: (fn: () => void) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    edit: (text: string) => patch({ text }),
    refresh,
    /**
     * One at a time: a second save is made from what the first one left. True
     * when what there was to save is written.
     */
    save: (intent: SaveIntent): Promise<boolean> => {
      const run = queue.then(() => write(intent));
      queue = run.catch(() => undefined);
      return run;
    },
    revert: () => patch({ ...revertDoc(snapshot), error: null }),
    useTheirs: () => patch({ ...takeTheirs(snapshot), error: null }),
    /** Its text went to another window, which saves it from here on. */
    release: () => {
      released = true;
    },
  };
}
