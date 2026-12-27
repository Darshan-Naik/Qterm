import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SessionInfo } from "../store/types.ts";
import { panelTabId } from "./panelTabs.ts";
import { workingSessionId } from "./workingSession.ts";

const session = (id: string, projectId: string, cwd = `/${projectId}`): SessionInfo => ({ id, name: id, projectId, cwd });
const sessions = [session("a", "p", "/p-worktree"), session("b", "q"), session("home", "")];
const at = (focusedSessionId: string | null, lastSessionId: string | null) => ({ focusedSessionId, lastSessionId, sessions });

const file = panelTabId({ kind: "file", projectId: "p", path: "a.ts" });
const loose = panelTabId({ kind: "file", projectId: null, path: "/tmp/a.ts" });

describe("workingSessionId", () => {
  it("is the session in front", () => {
    assert.equal(workingSessionId(at("b", "a")), "b");
    assert.equal(workingSessionId(at(null, "a")), null);
  });

  it("stays with the session a file was opened from", () => {
    assert.equal(workingSessionId(at(file, "a")), "a");
    assert.equal(workingSessionId(at(loose, "b")), "b");
  });

  it("isn't one of another project, or one that is gone", () => {
    assert.equal(workingSessionId(at(file, "b")), null);
    assert.equal(workingSessionId(at(file, "closed")), null);
    assert.equal(workingSessionId(at(file, null)), null);
  });
});
