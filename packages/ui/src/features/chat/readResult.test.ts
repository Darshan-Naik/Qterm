import assert from "node:assert/strict";
import { test } from "node:test";
import { parseReadResult } from "./readResult.ts";

test("a numbered file comes apart into its numbers and its text", () => {
  assert.deepEqual(parseReadResult("     9\tconst a = 1;\n    10→\n    11\t\treturn a;\n"), {
    numbers: [9, 10, 11],
    code: "const a = 1;\n\n\treturn a;",
    note: "",
  });
});

test("a long file that was cut is still a file", () => {
  assert.deepEqual(parseReadResult("1\tone\n2\ttw\n… (1200 more characters)"), {
    numbers: [1, 2],
    code: "one\ntw",
    note: "… (1200 more characters)",
  });
});

test("anything else shows as it came", () => {
  assert.equal(parseReadResult("An image of a cat"), null);
  assert.equal(parseReadResult("1\tone\n<note>This file is empty</note>"), null);
  assert.equal(parseReadResult(""), null);
});
