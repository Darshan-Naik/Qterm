import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SessionInfo } from "../../store/types.ts";
import type { SessionNode } from "./groupProjectSessions.ts";
import { takeScheduleRuns } from "./scheduleSessions.ts";

const node = (id: string, over: Partial<SessionInfo> = {}, children: SessionNode[] = []): SessionNode => ({
  session: { id, name: id, projectId: "p", cwd: "/p", ...over },
  children,
});
const ran = { createdBy: "schedule" };
const ids = (nodes: SessionNode[] | undefined) => (nodes ?? []).map((n) => n.session.id);

describe("takeScheduleRuns", () => {
  const schedules = [
    { id: "s1", sessionId: "now", runs: [{ sessionId: "now" }, { sessionId: "before" }, {}] },
    { id: "s2", sessionId: "mine", runs: [] },
  ];

  it("puts what a schedule started under it, with what is under that", () => {
    const { rest, under } = takeScheduleRuns(
      [node("a"), node("now", ran, [node("sub")]), node("before", ran), node("z")],
      schedules
    );
    assert.deepEqual(ids(rest), ["a", "z"]);
    assert.deepEqual(ids(under.get("s1")), ["now", "before"]);
    assert.deepEqual(ids(under.get("s1")?.[0].children), ["sub"]);
  });

  it("leaves the user's own, the pinned and those of a schedule not listed", () => {
    const roots = [node("mine"), node("now", { ...ran, pinned: true }), node("orphan", ran)];
    const { rest, under } = takeScheduleRuns(roots, schedules);
    assert.deepEqual(ids(rest), ["mine", "now", "orphan"]);
    assert.equal(under.size, 0);
    assert.equal(takeScheduleRuns(roots, []).rest, roots);
  });
});
