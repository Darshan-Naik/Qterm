import assert from "node:assert/strict";
import { test } from "node:test";
import { AUTO_COMPACT_AGENT, compactLabel, compactNote } from "./autoCompact.ts";

test("a size is named by its tokens, the agent's own by what it settled on", () => {
  assert.equal(compactLabel(300_000, {}), "300k");
  assert.equal(compactLabel(1_000_000, {}), "1M");
  assert.equal(compactLabel(AUTO_COMPACT_AGENT, {}), "Auto");
  assert.equal(compactLabel(AUTO_COMPACT_AGENT, { auto: 200_000 }), "Auto (200k)");
});

test("how far off it is, never below zero", () => {
  assert.equal(compactNote(50_000, 170_000), "120k to go");
  assert.equal(compactNote(180_000, 170_000), "0 to go");
  assert.equal(compactNote(50_000, undefined), "Lower uses fewer tokens");
});
