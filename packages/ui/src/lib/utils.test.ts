import assert from "node:assert/strict";
import { test } from "node:test";
import { cn } from "./utils.ts";

test("the app's own sizes sit beside a colour, and replace a size", () => {
  assert.equal(cn("text-meta", "text-foreground"), "text-meta text-foreground");
  assert.equal(cn("text-sm text-foreground", "text-micro"), "text-foreground text-micro");
  assert.equal(cn("text-read", "text-base"), "text-base");
});

test("the app's own shadows replace one another", () => {
  assert.equal(cn("shadow-menu", "shadow-dialog"), "shadow-dialog");
  assert.equal(cn("shadow-menu", "shadow-none"), "shadow-none");
});
