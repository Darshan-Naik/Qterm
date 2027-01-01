import assert from "node:assert/strict";
import { it } from "node:test";
import { homeRelative } from "./homePath.ts";

it("shortens what is in a home folder and leaves the rest", () => {
  assert.equal(homeRelative("/Users/ana/code/shop"), "~/code/shop");
  assert.equal(homeRelative("/home/ana"), "~");
  assert.equal(homeRelative("/private/tmp/x"), "/private/tmp/x");
  assert.equal(homeRelative("/Volumes/Users/ana/x"), "/Volumes/Users/ana/x");
});
