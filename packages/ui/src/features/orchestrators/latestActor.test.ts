import assert from "node:assert/strict";
import { it } from "node:test";
import { latestActor } from "./latestActor.ts";

it("follows whoever spoke last, passing over the user and those released", () => {
  const members = [{ sessionId: "lead" }, { sessionId: "a" }, { sessionId: "gone", state: "dismissed" }];
  const from = (...ids: string[]) => ids.map((fromSessionId) => ({ fromSessionId }));
  assert.equal(latestActor(from("lead", "a", "gone", ""), members), "a");
  assert.equal(latestActor(from("", "gone"), members), null);
  assert.equal(latestActor([], members), null);
});
