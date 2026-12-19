import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  modelEffortOptions,
  pickModelEffort,
  resolveQuickEntryAgent,
  sanitizeQuickEntryMemory,
} from "./quickEntryChoices.ts";

const MODELS = [
  { id: "big", label: "Big", efforts: ["low", "high"] },
  { id: "small", label: "Small", efforts: ["low"] },
];

describe("sanitizeQuickEntryMemory", () => {
  it("drops junk and empty choices", () => {
    assert.deepEqual(sanitizeQuickEntryMemory(null), { choices: {} });
    assert.deepEqual(
      sanitizeQuickEntryMemory({ agent: "a", choices: { a: { model: "big", x: 1 }, b: {}, c: 3 } }),
      { agent: "a", choices: { a: { model: "big" } } }
    );
  });
});

describe("resolveQuickEntryAgent", () => {
  it("prefers remembered, then default, then first", () => {
    assert.equal(resolveQuickEntryAgent(["a", "b"], "b", "a"), "b");
    assert.equal(resolveQuickEntryAgent(["a", "b"], "gone", "b"), "b");
    assert.equal(resolveQuickEntryAgent(["a", "b"], undefined, "gone"), "a");
    assert.equal(resolveQuickEntryAgent([], "a", "a"), null);
  });
});

describe("model and effort list", () => {
  it("lists models then the chosen model's levels", () => {
    const options = modelEffortOptions(MODELS, { model: "big", effort: "high" }, (l) => l.toUpperCase());
    assert.deepEqual(
      options.map((o) => [o.id, o.label, Boolean(o.checked)]),
      [
        ["model:big", "Big", true],
        ["model:small", "Small", false],
        ["effort:low", "LOW", false],
        ["effort:high", "HIGH", true],
      ]
    );
  });

  it("drops an effort the new model lacks", () => {
    assert.deepEqual(pickModelEffort(MODELS, { model: "big", effort: "high" }, "model:small"), {
      model: "small",
    });
    assert.deepEqual(pickModelEffort(MODELS, { model: "big" }, "effort:low"), {
      model: "big",
      effort: "low",
    });
    assert.deepEqual(pickModelEffort(MODELS, { model: "big" }, "nope"), { model: "big" });
  });
});
