import assert from "node:assert/strict";
import { test } from "node:test";
import { diffTargetFor } from "./diffTarget.ts";

test("the working tree's diff while there is one, then the staged one, then none", () => {
  const files = [
    { path: "a.ts", staged: true, unstaged: true },
    { path: "b.ts", staged: true, unstaged: false },
    { path: "web/c.ts", staged: false, unstaged: true },
  ];
  assert.equal(diffTargetFor(files, "a.ts")?.staged, false);
  assert.equal(diffTargetFor(files, "b.ts")?.staged, true);
  assert.equal(diffTargetFor(files, "c.ts")?.path, "web/c.ts");
  assert.equal(diffTargetFor(files, "gone.ts"), null);
});
