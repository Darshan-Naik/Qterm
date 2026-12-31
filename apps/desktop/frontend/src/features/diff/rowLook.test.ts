import assert from "node:assert/strict";
import { it } from "node:test";
import type { DiffLine } from "./parseDiff.ts";
import { longestLine } from "./rowLook.ts";

const line = (text: string): DiffLine => ({ kind: "context", oldNo: 1, newNo: 1, text });

it("longestLine counts tabs to their stop and wide characters twice", () => {
  assert.equal(longestLine([line("abc"), line("\tx")]), 5);
  assert.equal(longestLine([line("ab\tx")]), 5);
  assert.equal(longestLine([line("日本語"), line("abcd")]), 6);
  assert.equal(longestLine([]), 0);
});
