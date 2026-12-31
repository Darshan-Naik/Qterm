import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createFloatingRegistry } from "./floatingRegistry.ts";

describe("createFloatingRegistry", () => {
  it("closes sibling floating surfaces while keeping ancestors alive", () => {
    const reg = createFloatingRegistry();
    const closed: string[] = [];
    reg.addListener("overflow", () => closed.push("overflow"));
    reg.addListener("run", () => closed.push("run"));
    reg.addListener("usage", () => closed.push("usage"));

    reg.markOpen("overflow");
    reg.markOpen("run");
    reg.claim(["overflow", "run"]);
    assert.deepEqual(closed, ["usage"]);
    assert.equal(reg.hasOpen(), true);

    closed.length = 0;
    reg.markOpen("usage");
    reg.claim(["overflow", "usage"]);
    assert.deepEqual(closed, ["run"]);
    assert.equal(reg.hasOpen(), true);
  });

  it("closes all open surfaces synchronously when a dialog opens and marks them closedByDialog", () => {
    const reg = createFloatingRegistry();
    let usageClosed = false;
    reg.addListener("usage", () => {
      usageClosed = true;
    });

    reg.markOpen("usage");
    assert.equal(reg.hasOpen(), true);

    reg.dismissAll(true);
    assert.equal(usageClosed, true);
    assert.equal(reg.hasOpen(), false);
    assert.equal(reg.consumeClosedByDialog("usage"), true);
    // Consumed once.
    assert.equal(reg.consumeClosedByDialog("usage"), false);
  });

  it("does not mark surfaces opened later inside a dialog as closedByDialog", () => {
    const reg = createFloatingRegistry();
    reg.addListener("inner-menu", () => {});

    // Dialog opens before menu.
    reg.dismissAll(true);
    reg.markOpen("inner-menu");
    reg.markClosed("inner-menu");
    assert.equal(reg.hasOpen(), false);
    assert.equal(reg.consumeClosedByDialog("inner-menu"), false);
  });
});
