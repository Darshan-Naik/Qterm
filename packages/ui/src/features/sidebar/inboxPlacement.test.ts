import { test } from "node:test";
import assert from "node:assert/strict";
import {
  INBOX_RULES,
  arrange,
  arrangementSignature,
  bucketOfAnim,
  loudestBucket,
  place,
  positionIn,
  recentSection,
  startOfDay,
  type Placed,
} from "./inboxPlacement.ts";

const status = INBOX_RULES.status;

function sectionOfKey(placed: ReadonlyMap<string, Placed>, key: string) {
  return placed.get(key)?.section;
}

test("new entries are filed at once", () => {
  const { placed, wakeAt } = place(new Map(), [{ key: "a", section: "working", at: 5 }], 0, true, status);
  assert.equal(sectionOfKey(placed, "a"), "working");
  assert.equal(wakeAt, null);
});

test("a section change waits for the state to settle", () => {
  const first = place(new Map(), [{ key: "a", section: "working", at: 1 }], 0, false, status).placed;
  const flip = place(first, [{ key: "a", section: "idle", at: 1 }], 1_000, false, status);
  assert.equal(sectionOfKey(flip.placed, "a"), "working");
  assert.equal(flip.wakeAt, 4_000);
  const settled = place(flip.placed, [{ key: "a", section: "idle", at: 1 }], 4_000, false, status);
  assert.equal(sectionOfKey(settled.placed, "a"), "idle");
});

test("a flicker that settles back never moves", () => {
  const first = place(new Map(), [{ key: "a", section: "working", at: 1 }], 0, false, status).placed;
  const flip = place(first, [{ key: "a", section: "idle", at: 1 }], 1_000, false, status).placed;
  const back = place(flip, [{ key: "a", section: "working", at: 1 }], 2_000, false, status).placed;
  assert.equal(back.get("a")?.pending, undefined);
  const later = place(back, [{ key: "a", section: "idle", at: 1 }], 4_500, false, status);
  // The settle clock restarted with the second flip.
  assert.equal(sectionOfKey(later.placed, "a"), "working");
  assert.equal(later.wakeAt, 7_500);
});

test("needing the user moves at once", () => {
  const first = place(new Map(), [{ key: "a", section: "working", at: 1 }], 0, false, status).placed;
  const next = place(first, [{ key: "a", section: "needs-you", at: 1 }], 10, false, status);
  assert.equal(sectionOfKey(next.placed, "a"), "needs-you");
});

test("pinning moves at once in recent", () => {
  const rules = INBOX_RULES.recent;
  const first = place(new Map(), [{ key: "a", section: "today", at: 1 }], 0, false, rules).placed;
  const next = place(first, [{ key: "a", section: "pinned", at: 1 }], 10, false, rules);
  assert.equal(sectionOfKey(next.placed, "a"), "pinned");
});

test("nothing moves while held, then it goes when let go", () => {
  const first = place(new Map(), [{ key: "a", section: "working", at: 1 }], 0, false, status).placed;
  const held = place(first, [{ key: "a", section: "needs-you", at: 1 }], 10, true, status);
  assert.equal(sectionOfKey(held.placed, "a"), "working");
  assert.equal(held.wakeAt, null);
  const released = place(held.placed, [{ key: "a", section: "needs-you", at: 1 }], 20, false, status);
  assert.equal(sectionOfKey(released.placed, "a"), "needs-you");
});

test("order within a section refreshes at most every resort interval", () => {
  const first = place(
    new Map(),
    [
      { key: "a", section: "idle", at: 10 },
      { key: "b", section: "idle", at: 20 },
    ],
    0,
    false,
    status
  ).placed;
  const bumped = place(
    first,
    [
      { key: "a", section: "idle", at: 30 },
      { key: "b", section: "idle", at: 20 },
    ],
    1_000,
    false,
    status
  );
  assert.deepEqual(arrange(bumped.placed, ["idle"])[0].keys, ["b", "a"]);
  assert.equal(bumped.wakeAt, 30_000);
  const resorted = place(
    bumped.placed,
    [
      { key: "a", section: "idle", at: 30 },
      { key: "b", section: "idle", at: 20 },
    ],
    30_000,
    false,
    status
  );
  assert.deepEqual(arrange(resorted.placed, ["idle"])[0].keys, ["a", "b"]);
});

test("entries that leave drop out", () => {
  const first = place(new Map(), [{ key: "a", section: "idle", at: 1 }], 0, false, status).placed;
  const next = place(first, [], 10, true, status);
  assert.equal(next.placed.size, 0);
});

test("arrangement signature and positions", () => {
  const sections = [
    { id: "needs-you", keys: ["x"] },
    { id: "idle", keys: ["a", "b"] },
  ];
  const sig = arrangementSignature(sections);
  assert.equal(sig, "needs-you:x|idle:a,b");
  assert.equal(positionIn(sig, "b"), "idle:1");
  assert.equal(positionIn(sig, "zz"), "");
});

test("buckets follow the loudest state", () => {
  assert.equal(bucketOfAnim("action_required"), "needs-you");
  assert.equal(bucketOfAnim("tool_use"), "working");
  assert.equal(bucketOfAnim("task_complete"), "unread");
  assert.equal(bucketOfAnim("idle"), "idle");
  assert.equal(bucketOfAnim(undefined), "idle");
  assert.equal(loudestBucket(["idle", "unread", "working"]), "working");
  assert.equal(loudestBucket(["unread", "needs-you"]), "needs-you");
  assert.equal(loudestBucket([]), "idle");
});

test("recent sections by day", () => {
  const now = new Date(2026, 5, 10, 15, 0).getTime();
  const today = startOfDay(now);
  assert.equal(recentSection(now, true, now), "pinned");
  assert.equal(recentSection(today + 1, false, now), "today");
  assert.equal(recentSection(today - 1, false, now), "yesterday");
  assert.equal(recentSection(today - 3 * 86_400_000, false, now), "week");
  assert.equal(recentSection(today - 30 * 86_400_000, false, now), "older");
});
