import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { extractPlanSteps, findDockedPlan, normalizePlanStatus, summarizePlan } from "./planSteps.ts";
import type { ChatItem } from "./types.ts";

describe("planSteps", () => {
  it("normalizes step statuses across agent conventions", () => {
    assert.equal(normalizePlanStatus("completed"), "done");
    assert.equal(normalizePlanStatus("done"), "done");
    assert.equal(normalizePlanStatus("in_progress"), "in_progress");
    assert.equal(normalizePlanStatus("running"), "in_progress");
    assert.equal(normalizePlanStatus("failed"), "failed");
    assert.equal(normalizePlanStatus("cancelled"), "skipped");
    assert.equal(normalizePlanStatus("pending"), "pending");
    assert.equal(normalizePlanStatus(undefined), "pending");
  });

  it("extracts steps from both plan items and legacy TodoWrite tool items", () => {
    const planItem: ChatItem = {
      kind: "plan",
      id: "p1",
      steps: [
        { id: "1", content: "Audit branch", status: "completed" },
        { id: "2", content: "Fix shell", status: "in_progress" },
      ],
    };
    const legacyItem: ChatItem = {
      kind: "tool",
      id: "t1",
      name: "TodoWrite",
      status: "done",
      result: JSON.stringify({
        todos: [
          { content: "Step A", status: "done" },
          { title: "Step B", status: "pending" },
        ],
      }),
    };

    assert.deepEqual(extractPlanSteps(planItem), [
      { id: "1", content: "Audit branch", status: "done" },
      { id: "2", content: "Fix shell", status: "in_progress" },
    ]);
    assert.deepEqual(extractPlanSteps(legacyItem), [
      { id: "step-1", content: "Step A", status: "done" },
      { id: "step-2", content: "Step B", status: "pending" },
    ]);
  });

  it("docks only a plan from the current turn after the latest user message", () => {
    const items: ChatItem[] = [
      { kind: "user", id: "u1", text: "First task" },
      {
        kind: "plan",
        id: "p1",
        steps: [{ id: "1", content: "Old step", status: "done" }],
      },
      { kind: "user", id: "u2", text: "Second task" },
    ];
    assert.equal(findDockedPlan(items), null);

    items.push({
      kind: "plan",
      id: "p2",
      steps: [
        { id: "1", content: "Step 1", status: "done" },
        { id: "2", content: "Step 2", status: "in_progress" },
        { id: "3", content: "Step 3", status: "pending" },
      ],
    });
    const docked = findDockedPlan(items);
    assert.equal(docked?.item.id, "p2");
    assert.equal(docked?.steps.length, 3);

    const summary = summarizePlan(docked!.steps);
    assert.equal(summary.done, 1);
    assert.equal(summary.total, 3);
    assert.equal(summary.activeStep?.content, "Step 2");
    assert.equal(summary.allDone, false);
  });
});
