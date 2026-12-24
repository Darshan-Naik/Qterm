import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { onUnsavedWork, setUnsaved } from "./unsavedWork.ts";

afterEach(() => {
  onUnsavedWork(null);
  for (const key of ["chat:a", "commit:/repo", "new-chat"]) setUnsaved(key, false);
});

describe("unsaved work", () => {
  it("tells only when the window starts and stops holding something", () => {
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
    const heard: boolean[] = [];
    onUnsavedWork((held) => heard.push(held));
    assert.deepEqual(heard, [true]);
  });

});
