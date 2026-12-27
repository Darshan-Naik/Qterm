type Editor = { dirty: boolean; read: () => string };

const MOVE_ALIAS_MS = 10_000;

/** Unsaved text by file, in editors on screen and from those that went. */
export class UnsavedText {
  private readonly buffers = new Map<string, string>();
  private readonly editors = new Map<string, Editor>();
  /** Dropped while its editor was still up: what that editor stashes as it goes is not wanted. */
  private readonly dropped = new Set<string>();
  // A file renamed or moved while open is reopened at its new path; its
  // buffer follows it there. The editor stashes on unmount, which can land
  // just after the move, so a short-lived alias catches that late stash.
  private readonly moved = new Map<string, { to: string; at: number }>();
  private readonly report: (held: boolean) => void;

  constructor(report: (held: boolean) => void) {
    this.report = report;
  }

  /** An editor came up for a file. The returned function is for when it goes. */
  open(path: string, read: () => string): () => void {
    const editor: Editor = { dirty: false, read };
    this.editors.set(path, editor);
    this.dropped.delete(path);
    return () => {
      if (this.editors.get(path) === editor) this.editors.delete(path);
      this.dropped.delete(path);
      this.changed();
    };
  }

  setDirty(path: string, dirty: boolean) {
    const editor = this.editors.get(path);
    if (!editor) return;
    editor.dirty = dirty;
    if (dirty) this.dropped.delete(path);
    this.changed();
  }

  stash(path: string, text: string) {
    if (this.dropped.has(path)) return;
    this.buffers.set(this.follow(path), text);
    this.changed();
  }

  /** Carry unsaved edits for a file (or everything under a folder) to its new path. */
  move(from: string, to: string) {
    this.moved.set(from, { to, at: Date.now() });
    for (const [path, text] of [...this.buffers]) {
      const next = this.follow(path);
      if (next === path) continue;
      this.buffers.delete(path);
      this.buffers.set(next, text);
    }
  }

  get(path: string): string | undefined {
    return this.buffers.get(path);
  }

  has(path: string): boolean {
    return !!this.editors.get(path)?.dirty || this.buffers.has(this.follow(path));
  }

  read(path: string): string | undefined {
    const editor = this.editors.get(path);
    return editor?.dirty ? editor.read() : this.buffers.get(this.follow(path));
  }

  drop(path: string) {
    this.buffers.delete(path);
    this.buffers.delete(this.follow(path));
    const editor = this.editors.get(path);
    if (editor?.dirty) {
      editor.dirty = false;
      this.dropped.add(path);
    }
    this.changed();
  }

  private follow(path: string): string {
    const now = Date.now();
    for (const [from, { to, at }] of this.moved) {
      if (now - at > MOVE_ALIAS_MS) {
        this.moved.delete(from);
        continue;
      }
      if (path === from) return to;
      if (path.startsWith(`${from}/`)) return to + path.slice(from.length);
    }
    return path;
  }

  private changed() {
    this.report(this.buffers.size > 0 || [...this.editors.values()].some((e) => e.dirty));
  }
}
