import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  afterWrite,
  createTextDocument,
  emptyDoc,
  isDirty,
  saveOver,
  takeRead,
  takeTheirs,
  type DocRead,
  type DocState,
  type DocWrite,
} from "./textDocument.ts";

const read = (text: string): DocRead => ({ kind: "text", text, version: `v:${text}` });
const open = (text: string): DocState => takeRead(emptyDoc(), read(text));
const typed = (from: string, text: string): DocState => ({ ...open(from), text });

describe("takeRead", () => {
  it("keeps what is typed in an empty file, however often it is read", () => {
    let doc = typed("", "hello");
    for (let i = 0; i < 3; i++) doc = takeRead(doc, read(""));
    assert.equal(doc.text, "hello");
    assert.equal(isDirty(doc), true);
    assert.equal(doc.disk.kind, "same");
  });

  it("follows the disk while nothing is unsaved", () => {
    assert.deepEqual(takeRead(open("one"), read("two")), open("two"));
    const doc = open("one");
    assert.equal(takeRead(doc, read("one")), doc);
  });

  it("keeps typed text and says so when the file changed", () => {
    let doc = takeRead(typed("one", "mine"), read("theirs"));
    assert.deepEqual(doc, {
      loaded: true,
      text: "mine",
      saved: "one",
      version: "v:one",
      disk: { kind: "changed", text: "theirs", version: "v:theirs" },
    });
    doc = takeRead(doc, read("one"));
    assert.equal(doc.disk.kind, "same");
    assert.equal(doc.text, "mine");
  });

  it("has nothing to say when they wrote the same text", () => {
    assert.deepEqual(takeRead(typed("one", "two"), read("two")), open("two"));
  });

  it("keeps the text of a file that is gone, and takes one that came back", () => {
    const gone = takeRead(typed("one", "mine"), { kind: "missing" });
    assert.equal(gone.text, "mine");
    assert.equal(gone.disk.kind, "missing");
    assert.equal(takeRead(gone, read("two")).disk.kind, "changed");
    assert.equal(takeRead(gone, read("one")).disk.kind, "same");
    const clean = takeRead(open("one"), { kind: "missing" });
    assert.equal(clean.loaded, true);
    assert.deepEqual(takeRead(clean, read("two")), open("two"));
  });

  it("lets go of a file that is no longer text only when nothing is unsaved", () => {
    const other: DocRead = { kind: "other", version: "bin" };
    assert.equal(takeRead(open("one"), other).loaded, false);
    const doc = takeRead(typed("one", "mine"), other);
    assert.deepEqual(doc.disk, { kind: "changed", text: null, version: "bin" });
    assert.equal(takeRead(doc, other), doc);
  });
});

describe("saveOver", () => {
  const changed = takeRead(typed("one", "mine"), read("theirs"));
  const missing = takeRead(typed("one", "mine"), { kind: "missing" });

  it("writes over what was read, and nothing when nothing changed", () => {
    assert.equal(saveOver(typed("one", "mine"), "save"), "v:one");
    assert.equal(saveOver(typed("one", "mine"), "auto"), "v:one");
    assert.equal(saveOver(open("one"), "save"), null);
  });

  it("never aims at their version unless the user keeps their own", () => {
    assert.equal(saveOver(changed, "auto"), null);
    assert.equal(saveOver(changed, "save"), "v:one");
    assert.equal(saveOver(changed, "mine"), "v:theirs");
  });

  it("brings a missing file back only when asked", () => {
    assert.equal(saveOver(missing, "auto"), null);
    assert.equal(saveOver(missing, "save"), "");
    assert.equal(saveOver(takeRead(open("one"), { kind: "missing" }), "save"), "");
  });
});

it("leaves what was typed during a save unsaved, and takes theirs", () => {
  const doc = afterWrite(typed("one", "two!"), "two", "v:two");
  assert.equal(isDirty(doc), true);
  assert.equal(doc.saved, "two");
  assert.deepEqual(takeTheirs(takeRead(typed("one", "mine"), read("theirs"))), open("theirs"));
});

/** A file on a pretend disk that checks versions the way the app does. */
function pretendFile(text: string) {
  const file: { text: string | null; writes: number } = { text, writes: 0 };
  return {
    file,
    io: {
      read: async (): Promise<DocRead> => (file.text === null ? { kind: "missing" } : read(file.text)),
      write: async (next: string, expected: string): Promise<DocWrite> => {
        const current = file.text === null ? "" : `v:${file.text}`;
        if (current !== expected) return { ok: false, error: "refused", reason: current ? "changed" : "missing" };
        file.text = next;
        file.writes += 1;
        return { ok: true, version: `v:${next}` };
      },
    },
  };
}

describe("createTextDocument", () => {
  it("refuses to save over a change it had not seen yet, and shows it", async () => {
    const { file, io } = pretendFile("one");
    const doc = createTextDocument(io);
    await doc.refresh();
    doc.edit("mine");
    file.text = "theirs";
    assert.equal(await doc.save("save"), false);
    assert.equal(file.text, "theirs");
    assert.deepEqual(doc.getSnapshot().disk, { kind: "changed", text: "theirs", version: "v:theirs" });
    assert.equal(await doc.save("auto"), false);
    file.text = "theirs, later";
    assert.equal(await doc.save("mine"), false, "only over what was shown");
    assert.equal(await doc.save("mine"), true);
    assert.equal(file.text, "mine");
  });

  it("does not take its own save for someone else's", async () => {
    const { file, io } = pretendFile("one");
    const doc = createTextDocument(io);
    await doc.refresh();
    doc.edit("two");
    const first = doc.save("auto");
    await Promise.resolve();
    doc.edit("three");
    assert.equal(await first, true);
    assert.equal(await doc.save("save"), true);
    assert.deepEqual(file, { text: "three", writes: 2 });
    assert.equal(isDirty(doc.getSnapshot()), false);
  });

  it("ignores a read that began before a save finished", async () => {
    const { io } = pretendFile("one");
    let slow: ((value: DocRead) => void) | undefined;
    let hold = false;
    const doc = createTextDocument({
      ...io,
      read: () => (hold ? new Promise<DocRead>((resolve) => (slow = resolve)) : io.read()),
    });
    await doc.refresh();
    doc.edit("two");
    hold = true;
    const stale = doc.refresh();
    await doc.save("save");
    slow?.(read("one"));
    await stale;
    assert.equal(doc.getSnapshot().text, "two");
    assert.equal(doc.getSnapshot().saved, "two");
  });

  it("writes nothing once its text is somewhere else", async () => {
    const { file, io } = pretendFile("one");
    const doc = createTextDocument(io);
    await doc.refresh();
    doc.edit("mine");
    doc.release();
    assert.equal(await doc.save("auto"), false);
    assert.equal(file.text, "one");
  });
});
