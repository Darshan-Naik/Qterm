import assert from "node:assert/strict";
import { test } from "node:test";
import { scheduleWarmUp, WARM_UP_QUIET_MS, type WarmUpPiece } from "./warmUpSchedule.ts";

function clock() {
  let now = 0;
  let nextId = 1;
  const timers = new Map<number, { at: number; fn: () => void }>();
  let idle: (() => void) | null = null;
  let done = 0;
  const flush = async () => {
    for (let i = 0; i < 10; i++) await Promise.resolve();
  };
  return {
    runtime: {
      now: () => now,
      setTimer: (fn: () => void, ms: number) => {
        timers.set(nextId, { at: now + ms, fn });
        return nextId++;
      },
      clearTimer: (id: number) => void timers.delete(id),
      whenIdle: (fn: () => void) => {
        idle = fn;
        return () => {
          idle = null;
        };
      },
      onDone: () => {
        done++;
      },
    },
    done: () => done,
    async pass(ms: number) {
      now += ms;
      for (const [id, t] of [...timers]) {
        if (t.at > now) continue;
        timers.delete(id);
        t.fn();
      }
      const fn = idle;
      idle = null;
      fn?.();
      await flush();
    },
  };
}

test("runs one piece per idle gap once the window has been left alone", async () => {
  const c = clock();
  const ran: string[] = [];
  scheduleWarmUp([() => ran.push("a"), () => ran.push("b")], c.runtime);
  await c.pass(WARM_UP_QUIET_MS - 1);
  assert.deepEqual(ran, []);
  await c.pass(1);
  assert.deepEqual(ran, ["a"]);
  await c.pass(0);
  assert.deepEqual(ran, ["a", "b"]);
  assert.equal(c.done(), 1);
});

test("waits again after input, and a piece cut short runs again", async () => {
  const c = clock();
  let release = () => {};
  let tries = 0;
  const piece: WarmUpPiece = async (guard) => {
    tries++;
    if (tries === 1) await new Promise<void>((r) => (release = r));
    return guard.interrupted ? false : undefined;
  };
  const handle = scheduleWarmUp([piece], c.runtime);
  await c.pass(1000);
  handle.activity();
  await c.pass(WARM_UP_QUIET_MS - 1);
  assert.equal(tries, 0);
  await c.pass(1);
  assert.equal(tries, 1);
  handle.activity();
  release();
  await c.pass(0);
  assert.equal(tries, 1);
  await c.pass(WARM_UP_QUIET_MS);
  assert.equal(tries, 2);
  assert.equal(c.done(), 1);
});

test("a piece that fails doesn't stop the rest, and a cancelled one runs nothing more", async () => {
  const c = clock();
  const ran: string[] = [];
  const handle = scheduleWarmUp(
    [() => Promise.reject(new Error("no")), () => ran.push("b"), () => ran.push("c")],
    c.runtime,
  );
  await c.pass(WARM_UP_QUIET_MS);
  await c.pass(0);
  assert.deepEqual(ran, ["b"]);
  handle.cancel();
  await c.pass(WARM_UP_QUIET_MS);
  assert.deepEqual(ran, ["b"]);
  assert.equal(c.done(), 1);
});
