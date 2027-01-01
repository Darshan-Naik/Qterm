import assert from "node:assert/strict";
import { it } from "node:test";
import { headerTexts } from "./headerTexts.ts";

it("headerTexts splits the file name from its folder, or shows the old path on a rename", () => {
  assert.deepEqual(headerTexts({ path: "src/app/main.ts" }), ["main.ts", "src/app"]);
  assert.deepEqual(headerTexts({ path: "README.md" }), ["README.md", ""]);
  assert.deepEqual(headerTexts({ path: "src/new.ts", oldPath: "src/old.ts" }), ["new.ts", "from src/old.ts"]);
});
