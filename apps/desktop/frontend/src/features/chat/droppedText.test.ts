import assert from "node:assert/strict";
import { test } from "node:test";
import { readDroppedText } from "./droppedText.ts";

test("only paths are files to attach", () => {
  assert.deepEqual(readDroppedText("file:///a/my%20notes.md\r\n", ""), { paths: ["/a/my notes.md"] });
  assert.deepEqual(readDroppedText("", "/a/b.ts\n./c.ts"), { paths: ["/a/b.ts", "./c.ts"] });
});

test("a selection stays as it was picked, whatever its lines start with", () => {
  const text = "Try this:\n/etc/hosts\n# a heading\n";
  assert.deepEqual(readDroppedText("", text), { text });
  assert.deepEqual(readDroppedText("", "// a comment"), { text: "// a comment" });
});

test("a link is its address", () => {
  assert.deepEqual(readDroppedText("https://example.com/", ""), { text: "https://example.com/" });
  assert.equal(readDroppedText("", "  "), null);
});
