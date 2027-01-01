import assert from "node:assert/strict";
import { test } from "node:test";
import { isMachineHome, listedPlaces, machineAway, machineOfPath, machineStatusLine, machineSystem, machineTone, pathOnMachine, type MachineStatus } from "./machineNames.ts";

test("a path says which machine it is on", () => {
  assert.equal(machineOfPath("/@devbox/home/me"), "devbox");
  assert.equal(machineOfPath("/@devbox"), "devbox");
  assert.equal(machineOfPath("/Users/me/node_modules/@types/node"), "");
  assert.equal(machineOfPath("/@Scope/x"), "");
  assert.equal(machineOfPath(undefined), "");
});

test("a path is shown as the machine writes it", () => {
  assert.equal(pathOnMachine("/@devbox/home/me"), "/home/me");
  assert.equal(pathOnMachine("/@devbox"), "/");
  assert.equal(pathOnMachine("/Users/me"), "/Users/me");
});

test("only a machine's own Home is one", () => {
  assert.ok(isMachineHome("home@devbox"));
  assert.ok(!isMachineHome("home"));
});

test("a machine that can't be reached says why", () => {
  assert.equal(machineStatusLine({ status: "unreachable", problem: "It may be off." }), "It may be off.");
  assert.equal(machineStatusLine({ status: "connected", updateWaiting: true }), "Connected. Updates when its agents are done.");
  assert.equal(machineTone("refused"), "bad");
  assert.equal(machineTone("installing"), "busy");
});

test("a machine says what it is, once it has said", () => {
  assert.equal(machineSystem({ os: "darwin", arch: "arm64" }), "macOS, Apple silicon");
  assert.equal(machineSystem({ os: "linux", arch: "amd64" }), "Linux, Intel or AMD");
  assert.equal(machineSystem({ os: "linux" }), "Linux");
  assert.equal(machineSystem({}), "");
});

test("what is shown of a machine that can't be reached, and the way back", () => {
  const away = (status: MachineStatus, over = {}) => machineAway({ name: "Home mac", status, ...over });
  assert.deepEqual(away("unreachable", { problem: "It may be asleep." }), {
    busy: false, title: "Home mac is offline", why: "It may be asleep.", action: "Try again",
  });
  assert.equal(away("off").action, "Connect");
  assert.equal(away("refused", { signIn: "password" }).action, "Sign in");
  assert.deepEqual([away("connecting").busy, away("connecting").action], [true, ""]);
});

test("a machine kept out of the sidebar takes its projects along, and nothing else", () => {
  const all = [{ id: "mine" }, { id: "a", machine: "box" }, { id: "b", machine: "home" }];
  assert.deepEqual(listedPlaces(all, new Set(["box"])).map((p) => p.id), ["mine", "b"]);
  assert.equal(listedPlaces(all, new Set()), all);
});
