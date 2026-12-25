import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createSlowFrames } from "./slowFrames.ts";

function clock() {
  const timers: (() => void)[] = [];
  const frames: ((now: number) => void)[] = [];
  const slow = createSlowFrames({ later: (run) => timers.push(run), frame: (run) => frames.push(run) });
  const step = (now: number) => {
    timers.splice(0).forEach((run) => run());
    frames.splice(0).forEach((run) => run(now));
  };
  return { slow, step, timers };
}

describe("slow frames", () => {
  it("draws everything waiting in one frame, once", () => {
    const { slow, step, timers } = clock();
    const seen: string[] = [];
    slow.request(() => seen.push("a"));
    slow.request(() => seen.push("b"));
    assert.equal(timers.length, 1);
    step(1);
    step(2);
    assert.deepEqual(seen, ["a", "b"]);
  });

  it("keeps a loop going a step at a time, until it is cancelled", () => {
    const { slow, step, timers } = clock();
    let drawn = 0;
    const loop = () => {
      drawn++;
      slow.request(loop);
    };
    slow.request(loop);
    step(1);
    step(2);
    assert.equal(drawn, 2);
    slow.cancel(loop);
    step(3);
    assert.equal(drawn, 2);
    assert.equal(timers.length, 0);
  });
});
