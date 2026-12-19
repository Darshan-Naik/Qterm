import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  chooseField,
  chooseModel,
  hasChatChoices,
  resolveChoiceModel,
  sanitizeChatChoices,
} from "./chatChoices.ts";

describe("chat choices", () => {
  it("keeps only non-empty strings", () => {
    assert.deepEqual(sanitizeChatChoices({ model: " opus ", effort: "", permissionMode: 3 }), {
      model: "opus",
    });
    assert.deepEqual(sanitizeChatChoices(null), {});
    assert.equal(hasChatChoices({}), false);
    assert.equal(hasChatChoices({ effort: "high" }), true);
  });

  it("drops an effort the new model doesn't offer", () => {
    const picked = { model: "a", effort: "max" };
    assert.deepEqual(chooseModel(picked, { id: "b", efforts: ["low", "high"] }), { model: "b" });
    assert.deepEqual(chooseModel(picked, { id: "c", efforts: ["max"] }), { model: "c", effort: "max" });
  });

  it("clears the model for the agent default", () => {
    assert.deepEqual(chooseModel({ model: "a", permissionMode: "auto" }, { id: "" }), {
      permissionMode: "auto",
    });
  });

  it("sets and clears single fields", () => {
    assert.deepEqual(chooseField({}, "effort", "low"), { effort: "low" });
    assert.deepEqual(chooseField({ effort: "low" }, "effort", ""), {});
  });

  it("resolves the picked model or the first", () => {
    const models = [{ id: "x" }, { id: "y" }];
    assert.equal(resolveChoiceModel(models, {})?.id, "x");
    assert.equal(resolveChoiceModel(models, { model: "y" })?.id, "y");
    assert.equal(resolveChoiceModel(models, { model: "gone" }), undefined);
  });
});
