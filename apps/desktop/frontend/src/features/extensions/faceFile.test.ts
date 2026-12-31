import { test } from "node:test";
import assert from "node:assert/strict";
import { faceFile } from "./faceFile.ts";

test("a face written with either word for asleep sleeps", () => {
  const older = { image: "cat.svg", states: { sleeping: "zz.svg" } };
  const newer = { image: "cat.svg", states: { idle: "zz.svg", working: "busy.gif" } };
  for (const face of [older, newer]) {
    assert.equal(faceFile(face, "idle"), "zz.svg");
    assert.equal(faceFile(face, "sleeping"), "zz.svg");
  }
  assert.equal(faceFile(newer, "working"), "busy.gif");
  assert.equal(faceFile(newer, "happy"), "cat.svg");
  assert.equal(faceFile(newer), "cat.svg");
});
