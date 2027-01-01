import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { isUnsaved, unsavedAmong } from "../../lib/unsavedWork.ts";
import { DocumentShelf } from "./documentShelf.ts";
import type { FileRead } from "./types.ts";

const disk = new Map<string, string>();
let autoSave = false;
let gone: string[] = [];
let shelf: DocumentShelf;

beforeEach(() => {
  disk.clear();
  autoSave = false;
  gone = [];
  shelf = new DocumentShelf({
    read: async (path): Promise<FileRead> => {
      const content = disk.get(path);
      if (content === undefined) return { path, kind: "error", missing: true, error: "gone" };
      return { path, kind: "text", content, version: `v:${content}`, size: content.length, mtimeMs: 1 };
    },
    write: async (path, text, expected) => {
      const now = disk.get(path);
      const current = now === undefined ? "" : `v:${now}`;
      if (current !== expected) return { ok: false, reason: current ? "changed" : "missing", error: "refused" };
      disk.set(path, text);
      return { ok: true, version: `v:${text}` };
    },
    autoSaves: () => autoSave,
    reveal: () => undefined,
    shownAs: (path) => path.slice(3),
    onGone: (path) => gone.push(path),
  });
});

async function edit(path: string, text: string) {
  const file = shelf.open(path);
  const leave = file.hold();
  await file.doc.refresh();
  file.doc.edit(text);
  return { file, leave };
}

describe("DocumentShelf", () => {
  it("keeps unsaved text when its editor goes, and lists it", async () => {
    disk.set("/p/a", "one");
    const { leave } = await edit("/p/a", "mine");
    leave();
    assert.equal(shelf.unsavedText("/p/a"), "mine");
    assert.deepEqual(unsavedAmong(["/p/a"]), [{ key: "/p/a", path: "a" }]);
    shelf.open("/p/a").doc.revert();
    assert.equal(isUnsaved("/p/a"), false);
  });

  it("carries text and saves to a file's new name", async () => {
    disk.set("/p/dir/a", "one");
    const { file, leave } = await edit("/p/dir/a", "mine");
    disk.set("/p/new/a", "one");
    disk.delete("/p/dir/a");
    shelf.move("/p/dir", "/p/new");
    leave();
    assert.deepEqual([shelf.unsavedText("/p/new/a"), shelf.has("/p/dir/a"), gone], ["mine", false, ["/p/dir/a"]]);
    assert.deepEqual([isUnsaved("/p/dir/a"), isUnsaved("/p/new/a")], [false, true]);
    assert.equal(await file.doc.save("save"), true);
    assert.equal(disk.get("/p/new/a"), "mine");
  });

  it("writes what auto save was about to when the editor goes", async () => {
    disk.set("/p/a", "one");
    autoSave = true;
    const { file, leave } = await edit("/p/a", "mine");
    leave();
    assert.equal(await file.doc.save("auto"), true);
    assert.equal(disk.get("/p/a"), "mine");
  });

  it("hands text over, and what is left behind saves nothing", async () => {
    disk.set("/p/a", "one");
    const { file } = await edit("/p/a", "mine");
    const draft = shelf.draftOf("/p/a");
    shelf.drop("/p/a");
    assert.equal(await file.doc.save("save"), false);
    shelf.receive("/p/a", draft!);
    assert.equal(shelf.unsavedText("/p/a"), "mine");
    assert.equal(await shelf.open("/p/a").doc.save("save"), true);
    assert.equal(disk.get("/p/a"), "mine");
  });

  it("keeps the text of a deleted file until its tab is closed", async () => {
    disk.set("/p/a", "one");
    const file = shelf.open("/p/a");
    const leave = file.hold();
    await file.doc.refresh();
    disk.delete("/p/a");
    await file.doc.refresh();
    leave();
    assert.equal(shelf.open("/p/a").doc.getSnapshot().text, "one");
    assert.equal(shelf.isOnlyCopy("/p/a"), true);
    shelf.closed("/p/a");
    assert.equal(shelf.has("/p/a"), false);
  });

  it("lets go of the files left longest ago, never of unsaved ones", async () => {
    disk.set("/p/a", "one");
    (await edit("/p/a", "mine")).leave();
    for (let i = 0; i < 31; i++) {
      disk.set(`/p/${i}`, "x");
      const file = shelf.open(`/p/${i}`);
      const leave = file.hold();
      await file.doc.refresh();
      leave();
    }
    assert.deepEqual(gone, ["/p/0"]);
    assert.equal(shelf.has("/p/a"), true);
    shelf.open("/p/a").doc.revert();
  });
});
