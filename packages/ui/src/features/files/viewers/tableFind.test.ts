import assert from "node:assert/strict";
import { it } from "node:test";
import { findInTable, MAX_TABLE_MATCHES } from "./tableFind.ts";

it("finds cells in every row, the header's too", () => {
  const rows = [["Name", "City"], ["Ann", "Oslo"], ["Osla", "Bergen"]];
  assert.deepEqual(findInTable(rows, " osl", false).matches, [{ row: 1, col: 1 }, { row: 2, col: 0 }]);
  assert.deepEqual(findInTable(rows, "name", true).matches, []);
  assert.deepEqual(findInTable(rows, " ", false).matches, []);
});

it("stops counting a match that is everywhere", () => {
  const rows = Array.from({ length: MAX_TABLE_MATCHES + 5 }, () => ["x"]);
  const { matches, capped } = findInTable(rows, "x", false);
  assert.equal(matches.length, MAX_TABLE_MATCHES);
  assert.equal(capped, true);
});
