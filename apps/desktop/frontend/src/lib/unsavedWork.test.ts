import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { applyUnsaved, clearUnsavedText, isUnsaved, onUnsavedWork, setUnsaved, setUnsavedText, unsavedAmong } from "./unsavedWork.ts";
import type { UnsavedFile } from "./unsavedFiles.ts";

type Heard = [boolean, UnsavedFile[]];

afterEach(() => {
  onUnsavedWork(null);
  for (const key of ["chat:a", "commit:/repo", "new-chat"]) setUnsaved(key, false);
  for (const key of ["/p/a.ts", "/p/b.ts"]) clearUnsavedText(key);
});

describe("unsaved work", () => {
  it("tells only when what is held changes", () => {
    const heard: boolean[] = [];
    onUnsavedWork((held) => heard.push(held));
    setUnsaved("chat:a", true);
    setUnsaved("chat:a", true);
    setUnsaved("commit:/repo", true);
    setUnsaved("chat:a", false);
    assert.deepEqual(heard, [true]);
    setUnsaved("commit:/repo", false);
    assert.deepEqual(heard, [true, false]);
  });

  it("tells a late listener what is already held", () => {
    setUnsaved("new-chat", true);
    const heard: Heard[] = [];
    onUnsavedWork((held, files) => heard.push([held, files]));
    assert.deepEqual(heard, [[true, []]]);
  });

  it("names the files, and says which are still unsaved after a save", async () => {
    const heard: Heard[] = [];
    onUnsavedWork((held, files) => heard.push([held, files]));
    let shown = "";
    const text = (key: string, saves: boolean) => ({
      key,
      path: key.slice(3),
      apply: async () => {
        if (saves) clearUnsavedText(key);
        return saves;
      },
      reveal: () => (shown = key),
    });
    setUnsavedText(text("/p/a.ts", true));
    setUnsavedText(text("/p/b.ts", false));
    assert.deepEqual(heard.at(-1), [true, [{ key: "/p/a.ts", path: "a.ts" }, { key: "/p/b.ts", path: "b.ts" }]]);
    assert.deepEqual(unsavedAmong(["/p/b.ts", "/p/c.ts"]), [{ key: "/p/b.ts", path: "b.ts" }]);
    assert.deepEqual(await applyUnsaved(["/p/a.ts", "/p/b.ts", "/p/c.ts"], "save"), ["/p/b.ts"]);
    assert.equal(shown, "/p/b.ts");
    assert.equal(isUnsaved("/p/a.ts"), false);
  });
});
