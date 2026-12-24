import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";
import { createPacer } from "./pacer.ts";

describe("createPacer", () => {
  it("runs at once, then once per gap while asked", () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      let runs = 0;
      const pacer = createPacer(() => runs++, 1000);
      pacer.ask();
      pacer.ask();
      pacer.ask();
      assert.equal(runs, 1);
      mock.timers.tick(1000);
      assert.equal(runs, 2);
      mock.timers.tick(5000);
      assert.equal(runs, 2);
      pacer.ask();
      assert.equal(runs, 3);
      pacer.ask();
      pacer.stop();
      mock.timers.tick(5000);
      assert.equal(runs, 3);
    } finally {
      mock.timers.reset();
    }
  });
});
