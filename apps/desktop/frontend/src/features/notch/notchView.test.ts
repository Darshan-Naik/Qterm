import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ALERT_WIDTH, HUB_WIDTH, headline, hubGroups, shapeOf, summary, topSession, viewOf } from "./notchView.ts";
import type { NotchAlert, NotchSnapshot } from "./types.ts";

const row = (sessionId: string, color?: string) => ({ sessionId, name: sessionId, color });
const alert = (over: Partial<NotchAlert> = {}): NotchAlert => ({
  id: "a1",
  kind: "approval",
  title: "Needs your approval",
  actions: [],
  createdAt: 0,
  durationMs: 1000,
  ...over,
});
const snap = (over: Partial<NotchSnapshot> = {}): NotchSnapshot => ({
  housing: { width: 184, height: 32 },
  mode: "always",
  expanded: false,
  alert: null,
  held: false,
  pending: [],
  activity: { waiting: [], running: [], done: [] },
  bots: [],
  ...over,
});
const busy = { waiting: [row("w")], running: [row("r", "#f0f")], done: [row("d")] };

describe("viewOf", () => {
  it("draws nothing without news", () => {
    assert.equal(viewOf(null), "dormant");
    assert.equal(viewOf(snap()), "dormant");
  });
  it("opens over an alert, and an alert over the status", () => {
    assert.equal(viewOf(snap({ expanded: true, alert: alert() })), "hub");
    assert.equal(viewOf(snap({ alert: alert(), activity: busy })), "alert");
    assert.equal(viewOf(snap({ activity: busy })), "compact");
  });
  it("shows only what waits when set to notifications", () => {
    const mode = "notifications" as const;
    assert.equal(viewOf(snap({ mode, activity: { ...busy, waiting: [] } })), "dormant");
    assert.equal(viewOf(snap({ mode, activity: busy })), "compact");
    assert.equal(viewOf(snap({ mode, pending: [alert()] })), "compact");
  });
});

describe("headline", () => {
  it("puts needing you first, then work, then what finished", () => {
    assert.equal(headline(snap({ activity: busy }))?.tone, "waiting");
    assert.deepEqual(headline(snap({ activity: { ...busy, waiting: [] } })), { tone: "running", color: "#f0f", count: 1 });
    assert.equal(headline(snap({ activity: { waiting: [], running: [], done: [row("d")] } }))?.tone, "done");
  });
  it("never counts a finished agent as needing you", () => {
    const s = snap({ activity: { waiting: [], running: [], done: [row("d")] } });
    assert.equal(headline(s)?.tone, "done");
    assert.equal(summary(s), "1 done");
  });
});

describe("summary", () => {
  it("says the headline in words", () => {
    assert.equal(summary(snap()), "All quiet");
    assert.equal(summary(snap({ activity: busy })), "1 needs you");
    assert.equal(summary(snap({ activity: { ...busy, waiting: [] } })), "1 running");
    assert.equal(summary(snap({ mode: "notifications", activity: { ...busy, waiting: [row("a"), row("b")] } })), "2 need you");
  });
});

describe("topSession", () => {
  it("goes to what is most pressing", () => {
    assert.equal(topSession(snap({ activity: busy })), "w");
    assert.equal(topSession(snap({ pending: [alert({ sessionId: "p" })], activity: { ...busy, waiting: [] } })), "p");
    assert.equal(topSession(snap({ activity: { ...busy, waiting: [] } })), "r");
    assert.equal(topSession(snap({ mode: "notifications", activity: { ...busy, waiting: [] } })), undefined);
  });
});

describe("hubGroups", () => {
  it("lists only groups with someone in them, and only waiting for notifications", () => {
    assert.deepEqual(hubGroups(snap({ activity: busy })).map((g) => g.key), ["waiting", "running", "done"]);
    assert.deepEqual(hubGroups(snap({ activity: { ...busy, running: [] } })).map((g) => g.key), ["waiting", "done"]);
    assert.deepEqual(hubGroups(snap({ mode: "notifications", activity: busy })).map((g) => g.key), ["waiting"]);
  });
});

describe("shapeOf", () => {
  const housing = { width: 184, height: 32 };
  it("is the housing itself when dormant", () => {
    const s = shapeOf("dormant", housing, 300);
    assert.deepEqual([s.width, s.height], [184, 32]);
  });
  it("keeps the housing's height until there is more to show", () => {
    assert.equal(shapeOf("compact", housing, 300).height, 32);
    assert.equal(shapeOf("hub", housing, 0).height, 32);
    const open = shapeOf("alert", housing, 140);
    assert.deepEqual([open.width, open.height], [ALERT_WIDTH, 140]);
    assert.equal(shapeOf("hub", housing, 200).width, HUB_WIDTH);
    assert.ok(open.radius > shapeOf("hub", housing, 32).radius);
  });
});
