import { test } from "node:test";
import assert from "node:assert/strict";
import { coverLook } from "./coverLook.ts";

test("a cover without a picture has the name's letter and a colour that stays", () => {
  assert.equal(coverLook(" git blame").letter, "G");
  assert.equal(coverLook("🧪 lab").letter, "🧪");
  assert.equal(coverLook("").letter, "");
  assert.equal(coverLook("Git blame").hue, coverLook("Git blame").hue);
  assert.notEqual(coverLook("Git blame").hue, coverLook("GitHub Dark").hue);
  assert.ok(coverLook("System usage").hue < 360);
});
