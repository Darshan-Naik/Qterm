import assert from "node:assert/strict";
import { it } from "node:test";
import { enabledRoles, hireIdFrom, newRole, parseList, roleFacts } from "./roleModel.ts";

it("makes a hire id a lead can type", () => {
  assert.equal(hireIdFrom("  Security Auditor! "), "security-auditor");
  assert.equal(hireIdFrom("***"), "");
});

it("reads a list however it was separated", () => {
  assert.deepEqual(parseList("typescript, testing,\n docs ,"), ["typescript", "testing", "docs"]);
});

it("counts the lead as on, whatever was saved for it", () => {
  const role = (name: string, enabled: boolean) => ({ ...newRole(), name, enabled });
  assert.equal(enabledRoles([role("lead", false), role("builder", true), role("tester", false)]), 2);
});

it("says what a role may do and what it runs on", () => {
  const role = { ...newRole(), writes: true, agents: [{ adapterId: "a" }, { adapterId: "b" }], requiredSkills: ["x"] };
  assert.equal(roleFacts(role, (id) => id.toUpperCase()), "Can edit files · A, then B · 1 skill");
  assert.equal(roleFacts(newRole(), String), "Read-only");
});
