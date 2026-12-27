import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { pickRow, rowsOf, searchRows } from "./modelRows.ts";

const opus = { id: "opus", label: "Opus", efforts: ["low", "high"] };
const sonnet = { id: "sonnet", label: "Sonnet", efforts: ["low"] };
const gpt = { id: "gpt-5.4", label: "GPT-5.4" };
const claude = rowsOf("claude", "Claude Code", [opus, sonnet], false);
const codex = rowsOf("codex", "Codex", [gpt], false);
const all = [...claude, ...codex, ...rowsOf("pi", "Pi", [], false)];
const names = (rows: typeof all) => rows.map((r) => `${r.adapterId}:${r.model?.id ?? ""}`);

describe("model picker rows", () => {
  it("offers the default where it is a choice, or all there is", () => {
    assert.deepEqual(names(rowsOf("claude", "Claude Code", [opus], true)), ["claude:", "claude:opus"]);
    assert.deepEqual(names(rowsOf("pi", "Pi", [], false)), ["pi:"]);
  });

  it("finds a model of any agent, by its name or its agent's", () => {
    assert.equal(names(searchRows("gpt", all, "claude"))[0], "codex:gpt-5.4");
    assert.equal(names(searchRows("codex", all, "claude"))[0], "codex:gpt-5.4");
    assert.equal(names(searchRows("pi", all, "claude")).includes("pi:"), true);
    assert.deepEqual(searchRows("zzzz", all, "claude"), []);
  });

  it("carries the effort to the nearest level the model has", () => {
    assert.deepEqual(pickRow(claude[0], "high"), { adapterId: "claude", model: "opus", effort: "high" });
    assert.deepEqual(pickRow(claude[1], "high"), { adapterId: "claude", model: "sonnet", effort: "low" });
    assert.deepEqual(pickRow(codex[0], "high"), { adapterId: "codex", model: "gpt-5.4" });
    assert.deepEqual(pickRow(claude[0], undefined), { adapterId: "claude", model: "opus" });
    assert.deepEqual(pickRow(rowsOf("pi", "Pi", [], false)[0], "high"), { adapterId: "pi" });
  });
});
