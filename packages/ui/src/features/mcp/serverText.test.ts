import assert from "node:assert/strict";
import { it } from "node:test";
import { formatArgs, linesToMap, mapToLines, parseArgs } from "./serverText.ts";

it("keeps arguments whole through the editor", () => {
  const args = ["-y", "@scope/pkg", "a b", 'say "hi"', "C:\\dir", "", "it's"];
  assert.deepEqual(parseArgs(formatArgs(args)), args);
  assert.deepEqual(parseArgs("  one   'two three' "), ["one", "two three"]);
  assert.equal(formatArgs(null), "");
});

it("reads one KEY=value per line", () => {
  const map = { TOKEN: "a=b", EMPTY: "" };
  assert.deepEqual(linesToMap(mapToLines(map)), map);
  assert.deepEqual(linesToMap("# note\n\nnonsense\n A = 1 "), { A: "1" });
});
