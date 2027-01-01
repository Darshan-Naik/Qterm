import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { selectOnce } from "./selection.ts";

type State = { names: Record<string, string> };
const state: State = { names: { a: "Ada", b: "Bo" } };

describe("selectOnce", () => {
  it("answers for the new prop while the state stays the same", () => {
    const byId = (id: string) => (s: State) => s.names[id];
    const first = selectOnce(null, state, byId("a"));
    assert.equal(selectOnce(first, state, byId("b")).value, "Bo");
  });

  it("runs a selector once per state", () => {
    let runs = 0;
    const select = (s: State) => {
      runs += 1;
      return Object.keys(s.names);
    };
    const first = selectOnce(null, state, select);
    assert.equal(selectOnce(first, state, select), first);
    assert.equal(runs, 1);
  });

  it("keeps the reference of an equal answer", () => {
    const keys = () => (s: State) => Object.keys(s.names);
    const same = (a: string[], b: string[]) => a.join() === b.join();
    const first = selectOnce(null, state, keys(), same);
    assert.equal(selectOnce(first, { ...state }, keys(), same).value, first.value);
  });
});
