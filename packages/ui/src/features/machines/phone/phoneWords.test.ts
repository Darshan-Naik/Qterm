import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { phoneNeed } from "./phoneWords.ts";

test("every state the engine has is drawn", () => {
  const go = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../../../../apps/desktop/internal/phonedoor/phonedoor.go"), "utf8");
  const states = [...go.slice(go.indexOf("// How things stand.")).split(")\n")[0].matchAll(/= "([a-z-]+)"/g)].map((m) => m[1]);
  assert.equal(states.length, 7);
  const fine = ["ready", "turning-on", "on"];
  for (const state of states) assert.equal(phoneNeed(state) === null, fine.includes(state), state);
});
