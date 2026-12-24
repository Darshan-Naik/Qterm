import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_TEAM_ROSTER, rosterRoleIds } from "./teamRoster.ts";

const roles = [{ id: "builder" }, { id: "reviewer" }, { id: "tester" }];

test("a team starts with the roles its project is used to", () => {
  assert.deepEqual(rosterRoleIds(DEFAULT_TEAM_ROSTER, roles, []), []);
  assert.deepEqual(rosterRoleIds(DEFAULT_TEAM_ROSTER, roles, ["tester"]), ["builder", "reviewer"]);
  assert.deepEqual(rosterRoleIds(DEFAULT_TEAM_ROSTER, roles, ["builder", "reviewer", "tester"]), []);
});

test("a pick wins over what the project is used to", () => {
  assert.deepEqual(rosterRoleIds({ roleIds: ["tester"], remember: false }, roles, ["tester"]), ["tester"]);
  assert.deepEqual(rosterRoleIds({ roleIds: [], remember: false }, roles, ["tester"]), []);
});
