import assert from "node:assert/strict";
import { test } from "node:test";
import { isMachineHome, machineOfPath, machineStatusLine, machineSystem, machineTone, pathOnMachine } from "./machineNames.ts";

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
