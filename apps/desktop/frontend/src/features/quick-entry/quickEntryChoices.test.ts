import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  currentWorktree,
  modelEffortOptions,
  pickModelEffort,
  pickPlace,
  placeOptions,
  resolveQuickEntryAgent,
  resolveQuickEntryProject,
  storedAgent,
} from "./quickEntryChoices.ts";

const MODELS = [
  { id: "big", label: "Big", efforts: ["low", "high"] },
  { id: "small", label: "Small", efforts: ["low"] },
];

describe("what the box remembers", () => {
  it("is the agent, whatever else is stored", () => {
    assert.equal(storedAgent({ agent: "a", choices: { a: { model: "big" } } }), "a");
    assert.equal(storedAgent({ agent: 3 }), "");
    assert.equal(storedAgent(null), "");
  });
});

describe("resolveQuickEntryProject", () => {
  it("prefers the last sent to, then the one open in the app, then the first", () => {
    assert.equal(resolveQuickEntryProject(["p", "q", "r"], "q", "r"), "q");
    assert.equal(resolveQuickEntryProject(["p", "q", "r"], "gone", "r"), "r");
    assert.equal(resolveQuickEntryProject(["p", "q"], null, "_default"), "p");
    assert.equal(resolveQuickEntryProject([], "p", "p"), null);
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

describe("projects and their worktrees", () => {
  const projects = [{ id: "p", name: "App" }, { id: "q", name: "Site" }];
  const known = { p: [{ path: "/w/app/.worktree/fix", branch: "fix/login" }, { path: "/w/loose", branch: "" }] };

  it("nests worktrees under their project, and a pick names both", () => {
    const options = placeOptions(projects, known, { projectId: "p", worktree: "/w/loose" });
    assert.deepEqual(
      options.map((o) => [o.label, Boolean(o.nested), Boolean(o.checked)]),
      [
        ["App", false, false],
        ["fix/login", true, false],
        ["loose", true, true],
        ["Site", false, false],
      ]
    );
    assert.deepEqual(pickPlace(options[1]!.id), { projectId: "p", worktree: "/w/app/.worktree/fix" });
    assert.deepEqual(pickPlace(options[3]!.id), { projectId: "q", worktree: "" });
  });

  it("goes back to the project's folder once a worktree is gone", () => {
    const place = { projectId: "p", worktree: "/w/removed" };
    assert.equal(currentWorktree(known, place), null);
    assert.equal(currentWorktree(null, place)?.path, "/w/removed");
    assert.equal(placeOptions(projects, known, place)[0]!.checked, true);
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

  it("marks what the model runs at when nothing is chosen", () => {
    const models = [{ id: "big", label: "Big", efforts: ["low", "high"], defaultEffort: "high" }];
    const checked = (choices: { effort?: string }) =>
      modelEffortOptions(models, choices, String).filter((o) => o.checked).map((o) => o.id);
    assert.deepEqual(checked({}), ["model:big", "effort:high"]);
    assert.deepEqual(checked({ effort: "low" }), ["model:big", "effort:low"]);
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
