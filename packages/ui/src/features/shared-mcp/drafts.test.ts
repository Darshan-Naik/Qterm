import assert from "node:assert/strict";
import { it } from "node:test";
import { draftProblem, toDraft, valuesNeeded } from "./drafts.ts";

const draft = (name: string, env: Record<string, string> = {}, required: string[] = []) =>
  toDraft({ name, config: { type: "stdio", command: "x", env }, required });

it("keeps names apart, of the ones to be added", () => {
  const all = [draft("a"), draft("a"), draft("b")];
  assert.match(draftProblem(all[0], all, []), /Two of these/);
  assert.equal(draftProblem(all[0], [all[0], { ...all[1], on: false }], []), "");
  assert.match(draftProblem(all[2], all, ["b"]), /already/);
});

it("names the values still to fill in", () => {
  assert.equal(valuesNeeded(draft("a", { KEY: "", OTHER: "" }, ["KEY"])), "Needs a value for KEY.");
  assert.equal(valuesNeeded(draft("a", { KEY: "1" }, ["KEY"])), "");
  // Taken out again: then it isn't wanted.
  assert.equal(valuesNeeded(draft("a", {}, ["KEY"])), "");
});
