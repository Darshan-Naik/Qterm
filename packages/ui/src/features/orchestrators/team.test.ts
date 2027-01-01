import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { teamOf, teamRows } from "./team.ts";

const seat = (sessionId: string, reportsTo?: string) => ({ sessionId, reportsTo });
const rows = (members: ReturnType<typeof seat>[], lead?: string) =>
  teamRows(teamOf(members, lead), lead).map((r) => [r.member.sessionId, r.depth, r.trail]);

describe("teamRows", () => {
  it("hangs everyone under who they report to, the lead on top", () => {
    assert.deepEqual(
      rows([seat("a", "lead"), seat("lead"), seat("b", "a"), seat("c")], "lead"),
      [
        ["lead", 1, [false]],
        ["a", 2, [false, true]],
        ["b", 3, [false, true, false]],
        ["c", 2, [false, false]],
      ]
    );
  });

  it("gives the lead whoever's boss has left", () => {
    assert.deepEqual(rows([seat("lead"), seat("a", "gone"), seat("b", "b")], "lead").map((r) => r[1]), [1, 2, 2]);
  });

  it("lists everyone though there is no lead, or two report to each other", () => {
    assert.deepEqual(rows([seat("a"), seat("b")]).map((r) => r[0]), ["a", "b"]);
    assert.deepEqual(
      rows([seat("lead"), seat("a", "b"), seat("b", "a")], "lead").map((r) => r[0]).sort(),
      ["a", "b", "lead"]
    );
  });
});
