import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildGraphRows } from "./graphLayout.ts";

describe("buildGraphRows", () => {
  it("places a linear history in one lane", () => {
    const rows = buildGraphRows([
      { hash: "c2", shortHash: "c2", author: "a", email: "", ts: 2, subject: "two", parents: ["c1"], refs: [] },
      { hash: "c1", shortHash: "c1", author: "a", email: "", ts: 1, subject: "one", parents: [], refs: [] },
    ]);
    assert.equal(rows.length, 2);
    assert.equal(rows[0].column, 0);
    assert.equal(rows[1].column, 0);
  });

  it("forks a merge parent into another lane", () => {
    const rows = buildGraphRows([
      {
        hash: "m",
        shortHash: "m",
        author: "a",
        email: "",
        ts: 3,
        subject: "merge",
        parents: ["a", "b"],
        refs: [],
      },
      { hash: "a", shortHash: "a", author: "a", email: "", ts: 2, subject: "a", parents: ["root"], refs: [] },
      { hash: "b", shortHash: "b", author: "a", email: "", ts: 2, subject: "b", parents: ["root"], refs: [] },
      { hash: "root", shortHash: "r", author: "a", email: "", ts: 1, subject: "root", parents: [], refs: [] },
    ]);
    assert.equal(rows[0].outgoing.length, 2);
    assert.ok(rows[0].width >= 2);
  });
});
