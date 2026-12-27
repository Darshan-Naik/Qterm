import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { UnsavedText } from "./unsavedText.ts";

describe("UnsavedText", () => {
  let held = false;
  let texts: UnsavedText;
  beforeEach(() => {
    held = false;
    texts = new UnsavedText((next) => (held = next));
  });

  /** An editor for a file with edits, as the viewer drives it. */
  const edit = (path: string, text: string) => {
    const close = texts.open(path, () => text);
    texts.setDirty(path, true);
    return () => {
      texts.stash(path, text);
      close();
    };
  };

  it("keeps edits when their editor goes, until they are dropped", () => {
    const leave = edit("/a", "one");
    assert.equal(texts.read("/a"), "one");
    leave();
    assert.equal(texts.get("/a"), "one");
    assert.equal(texts.has("/a"), true);
    assert.equal(held, true);
    texts.drop("/a");
    assert.equal(texts.has("/a"), false);
    assert.equal(held, false);
  });

  it("follows several files open side by side", () => {
    const leave = edit("/a", "one");
    const close = texts.open("/b", () => "two");
    close();
    assert.equal(held, true, "the other one is still edited");
    leave();
    assert.equal(texts.get("/a"), "one");
  });

  it("doesn't bring discarded edits back when their editor goes after", () => {
    const leave = edit("/a", "one");
    texts.drop("/a");
    assert.equal(texts.has("/a"), false);
    leave();
    assert.equal(texts.get("/a"), undefined);
    assert.equal(held, false);
    edit("/a", "again")();
    assert.equal(texts.get("/a"), "again");
  });

  it("keeps what is typed after a save", () => {
    let text = "saved";
    const close = texts.open("/a", () => text);
    texts.setDirty("/a", true);
    texts.drop("/a");
    text = "more";
    texts.setDirty("/a", true);
    texts.stash("/a", text);
    close();
    assert.equal(texts.get("/a"), "more");
  });

  it("carries edits to a file's new name, even stashed after the move", () => {
    edit("/dir/a", "one")();
    const leave = edit("/dir/b", "two");
    texts.move("/dir", "/new");
    leave();
    assert.equal(texts.get("/new/a"), "one");
    assert.equal(texts.get("/new/b"), "two");
  });
});
