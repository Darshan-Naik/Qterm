import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { choiceEdit, keptLines, parseConflicts } from "./conflictBlocks.ts";

const text = [
  "a",
  "<<<<<<< HEAD",
  "mine",
  "=======",
  "theirs",
  ">>>>>>> feature",
  "b",
  "<<<<<<< HEAD",
  "x",
  "||||||| base",
  "o",
  "=======",
  "y",
  ">>>>>>> other",
];

describe("conflict blocks", () => {
  it("finds two-way and diff3 blocks", () => {
    assert.deepEqual(parseConflicts(text), [
      { start: 2, base: undefined, separator: 4, end: 6 },
      { start: 8, base: 10, separator: 12, end: 14 },
    ]);
  });

  it("keeps what each choice asks for", () => {
    const [a, b] = parseConflicts(text);
    assert.deepEqual(keptLines(text, a, "current"), ["mine"]);
    assert.deepEqual(keptLines(text, a, "incoming"), ["theirs"]);
    assert.deepEqual(keptLines(text, a, "both"), ["mine", "theirs"]);
    assert.deepEqual(keptLines(text, b, "current"), ["x"]);
    assert.deepEqual(keptLines(text, b, "both"), ["x", "y"]);
  });

  it("ignores broken and look-alike markers", () => {
    assert.deepEqual(parseConflicts(["<<<<<<< a", "x", "<<<<<<<< not", "=======", "y"]), []);
    assert.deepEqual(parseConflicts(["<<<<<<<<", "=======", ">>>>>>>"]), []);
  });
});

describe("accepting a choice", () => {
  const accept = (text: string, choice: "current" | "incoming" | "both") => {
    const lines = text.split("\n");
    const edit = choiceEdit(lines, parseConflicts(lines)[0], choice, "\n");
    const rest = lines[edit.endLine - 1].slice(edit.endColumn - 1);
    return [...lines.slice(0, edit.startLine - 1), edit.text + rest, ...lines.slice(edit.endLine)].join("\n");
  };
  const block = "<<<<<<< a\nmine\n=======\ntheirs\n>>>>>>> b";

  it("keeps the last line break of the file, and adds none", () => {
    assert.equal(accept(`${block}\n`, "current"), "mine\n");
    assert.equal(accept(`${block}\n`, "both"), "mine\ntheirs\n");
    assert.equal(accept(block, "incoming"), "theirs");
  });

  it("keeps what is around it, and leaves no empty line for a side with nothing", () => {
    assert.equal(accept(`top\n${block}\nend\n`, "incoming"), "top\ntheirs\nend\n");
    assert.equal(accept("top\n<<<<<<< a\n=======\ntheirs\n>>>>>>> b\nend\n", "current"), "top\nend\n");
  });
});
