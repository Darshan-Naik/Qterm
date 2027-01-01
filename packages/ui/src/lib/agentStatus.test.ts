import assert from "node:assert/strict";
import { it } from "node:test";
import { agentStatus } from "./agentStatus.ts";

it("says an agent's state in a few words", () => {
  assert.deepEqual(agentStatus(false, undefined), { label: "Not installed", tone: "warn" });
  assert.deepEqual(agentStatus(true, undefined), { label: "Installed", tone: "muted" });
  assert.deepEqual(agentStatus(true, { authStatus: "unknown" }), { label: "Installed", tone: "muted" });
  assert.deepEqual(agentStatus(true, { authStatus: "not-signed-in" }), { label: "Not signed in", tone: "warn" });
  assert.deepEqual(agentStatus(true, { authStatus: "connected" }), { label: "Signed in", tone: "ok" });
  assert.deepEqual(agentStatus(true, { authStatus: "connected", authDetail: "a@b.c" }), {
    label: "Signed in · a@b.c",
    tone: "ok",
  });
});
