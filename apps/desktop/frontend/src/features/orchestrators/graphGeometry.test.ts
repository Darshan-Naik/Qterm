import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  NODE_H,
  NODE_W,
  approxLength,
  clampZoom,
  computeBounds,
  cubicBetween,
  fitViewportToBounds,
  hitTestNode,
  ROOT_ID,
  layoutTeamMembers,
  messageEnds,
  messageKindColor,
  messageKindLabel,
  midpointOf,
  pairKey,
  pointAt,
  previewMessageBody,
  screenToCanvas,
  zoomViewportAround,
} from "./graphGeometry.ts";

describe("layoutTeamMembers", () => {
  it("returns an empty layout for no members", () => {
    const out = layoutTeamMembers([]);
    assert.deepEqual(out, { nodes: [], edges: [], width: 0, height: 0 });
  });

  it("places lead centered at top, active members in a layered row, and released members below", () => {
    const out = layoutTeamMembers(
      [
        { sessionId: "s-lead", role: "lead", state: "active" },
        { sessionId: "s-plan", role: "planner", state: "active" },
        { sessionId: "s-build", role: "builder", state: "active" },
        { sessionId: "s-rev", role: "reviewer", state: "active" },
        { sessionId: "s-old", role: "tester", state: "dismissed" },
      ],
      "s-lead"
    );

    const byId = new Map(out.nodes.map((n) => [n.sessionId, n]));
    const lead = byId.get("s-lead")!;
    const plan = byId.get("s-plan")!;
    const build = byId.get("s-build")!;
    const rev = byId.get("s-rev")!;
    const old = byId.get("s-old")!;

    assert.equal(lead.tier, "lead");
    assert.equal(lead.y, 0);
    // Lead should be horizontally centered over the 3-member active row.
    assert.equal(lead.x, build.x);

    assert.equal(plan.tier, "active");
    assert.equal(build.tier, "active");
    assert.equal(rev.tier, "active");
    assert.ok(plan.y > lead.y + NODE_H);
    assert.ok(plan.x < build.x && build.x < rev.x);
    // Middle node of a 3+ active row has gentle downward arc offset.
    assert.ok(build.y > plan.y);

    assert.equal(old.tier, "released");
    assert.ok(old.y > build.y + NODE_H);

    // Every non-lead member has a reporting edge from lead.
    assert.equal(out.edges.length, 4);
    assert.ok(out.edges.every((e) => e.fromId === "s-lead"));
  });

  it("respects multi-level reportsTo hierarchy and guards against cycles", () => {
    const out = layoutTeamMembers(
      [
        { sessionId: "lead", role: "lead", state: "active" },
        { sessionId: "arch", role: "architect", state: "active", reportsTo: "lead" },
        { sessionId: "b1", role: "builder", state: "active", reportsTo: "arch" },
        { sessionId: "cycA", role: "builder", state: "active", reportsTo: "cycB" },
        { sessionId: "cycB", role: "reviewer", state: "active", reportsTo: "cycA" },
      ],
      "lead"
    );

    const byId = new Map(out.nodes.map((n) => [n.sessionId, n]));
    assert.equal(byId.size, 5);
    assert.ok(byId.get("b1")!.y > byId.get("arch")!.y + NODE_H);
    assert.ok(out.edges.some((e) => e.fromId === "arch" && e.toId === "b1"));
  });

  it("wraps wide rows when maxWidth is constrained", () => {
    const out = layoutTeamMembers(
      [
        { sessionId: "lead", role: "lead", state: "active" },
        { sessionId: "m1", role: "builder", state: "active" },
        { sessionId: "m2", role: "builder", state: "active" },
        { sessionId: "m3", role: "builder", state: "active" },
        { sessionId: "m4", role: "builder", state: "active" },
      ],
      "lead",
      NODE_W * 2 + 40
    );

    const m1 = out.nodes.find((n) => n.sessionId === "m1")!;
    const m3 = out.nodes.find((n) => n.sessionId === "m3")!;
    assert.ok(m3.y > m1.y + NODE_H, "third active member should wrap to next row");
  });
});

describe("cubicBetween, pointAt, midpointOf, approxLength, pairKey", () => {
  it("wires top-to-bottom vertically and side-to-side horizontally", () => {
    const vertical = cubicBetween({ x: 100, y: 0 }, { x: 100, y: 200 });
    assert.equal(vertical.p0.x, 100 + NODE_W / 2);
    assert.equal(vertical.p0.y, NODE_H);
    assert.equal(vertical.p3.x, 100 + NODE_W / 2);
    assert.equal(vertical.p3.y, 200);
    assert.ok(vertical.d.startsWith("M"));

    const horizontal = cubicBetween({ x: 0, y: 100 }, { x: 400, y: 100 });
    assert.equal(horizontal.p0.x, NODE_W);
    assert.equal(horizontal.p0.y, 100 + NODE_H / 2);
    assert.equal(horizontal.p3.x, 400);
    assert.equal(horizontal.p3.y, 100 + NODE_H / 2);
  });

  it("bows peer curves sideways away from straight reporting lines", () => {
    const straight = cubicBetween({ x: 0, y: 0 }, { x: 0, y: 200 }, 0);
    const bowed = cubicBetween({ x: 0, y: 0 }, { x: 0, y: 200 }, 32);
    const midStraight = midpointOf(straight);
    const midBowed = midpointOf(bowed);
    assert.notEqual(midStraight.x, midBowed.x);
    assert.ok(approxLength(bowed) > approxLength(straight));
  });

  it("evaluates exact curve endpoints and symmetric pair keys", () => {
    const curve = cubicBetween({ x: 10, y: 20 }, { x: 300, y: 220 }, 16);
    assert.deepEqual(pointAt(curve, 0), curve.p0);
    assert.deepEqual(pointAt(curve, 1), curve.p3);
    assert.deepEqual(midpointOf(curve), pointAt(curve, 0.5));
    assert.equal(pairKey("b", "a"), "a|b");
    assert.equal(pairKey("a", "b"), "a|b");
  });
});

describe("hitTestNode", () => {
  const rects = {
    a: { x: 0, y: 0 },
    b: { x: 240, y: 0 },
    c: { x: 20, y: 10 }, // overlaps a
  };

  it("matches points inside a node or within slop and excludes disallowed IDs", () => {
    assert.equal(hitTestNode({ x: 250, y: 20 }, rects), "b");
    assert.equal(hitTestNode({ x: 240 - 8, y: 20 }, rects, { slop: 10 }), "b");
    assert.equal(hitTestNode({ x: 240 - 15, y: 20 }, rects, { slop: 10 }), null);
    assert.equal(hitTestNode({ x: 250, y: 20 }, rects, { excludeIds: new Set(["b"]) }), null);
  });

  it("picks the node whose center is closest when rects overlap", () => {
    const nearA = hitTestNode({ x: 12, y: 12 }, rects);
    assert.equal(nearA, "a");
    const nearC = hitTestNode({ x: 20 + NODE_W - 2, y: 10 + NODE_H - 2 }, rects);
    assert.equal(nearC, "c");
  });
});

describe("viewport math", () => {
  it("computes bounds and fits them cleanly into a viewport", () => {
    assert.equal(computeBounds({}), null);
    const bounds = computeBounds({
      a: { x: 0, y: 0 },
      b: { x: 400, y: 300 },
    });
    assert.deepEqual(bounds, {
      minX: 0,
      minY: 0,
      maxX: 400 + NODE_W,
      maxY: 300 + NODE_H,
    });

    const view = fitViewportToBounds(bounds, 500, 320);
    assert.ok(view.k < 1 && view.k >= 0.35);
    // Transformed bounds must lie inside [0, 500] x [0, 320].
    assert.ok(bounds!.minX * view.k + view.x >= 0);
    assert.ok(bounds!.maxX * view.k + view.x <= 500.5);
    assert.ok(bounds!.minY * view.k + view.y >= 0);
    assert.ok(bounds!.maxY * view.k + view.y <= 320.5);
  });

  it("keeps cursor point invariant under zoomViewportAround and inverts via screenToCanvas", () => {
    const start = { x: 40, y: 60, k: 1 };
    const cx = 220;
    const cy = 140;
    const before = screenToCanvas(cx, cy, 0, 0, start);
    const zoomed = zoomViewportAround(start, 1.4, cx, cy);
    const after = screenToCanvas(cx, cy, 0, 0, zoomed);
    assert.ok(Math.abs(before.x - after.x) < 1e-9);
    assert.ok(Math.abs(before.y - after.y) < 1e-9);
    assert.equal(clampZoom(10), 1.85);
    assert.equal(clampZoom(0.01), 0.35);
  });
});

describe("messageEnds", () => {
  it("puts the user at the orchestrator's own node", () => {
    assert.deepEqual(messageEnds({ fromSessionId: "a", toSessionId: "b" }), { from: "a", to: "b" });
    assert.deepEqual(messageEnds({ fromSessionId: "", toSessionId: "b" }), { from: ROOT_ID, to: "b" });
    assert.deepEqual(messageEnds({ fromSessionId: "a", toSessionId: "" }), { from: "a", to: ROOT_ID });
    assert.equal(messageEnds({ fromSessionId: "", toSessionId: "" }), null);
  });
});

describe("message presentation helpers", () => {
  it("formats colors, labels, and markdown previews", () => {
    assert.equal(messageKindLabel("relay"), "Relay");
    assert.ok(messageKindColor("report").includes("status-success"));
    assert.equal(
      previewMessageBody("# Summary\n- Ready to merge `app.go`", 20),
      "Summary"
    );
    assert.equal(
      previewMessageBody("   \n**Done** checking all edge cases in the canvas layout.", 24),
      "Done checking all edge…"
    );
  });
});
