import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  mentionToken,
  rankCommands,
  rankPaths,
  replaceToken,
  slashToken,
  wrapIndex,
} from "./menuMatch.ts";

describe("composer menu matching", () => {
  it("finds a slash command at the start or after whitespace only", () => {
    assert.equal(slashToken("/rev", 4), "rev");
    assert.equal(slashToken("please /rev", 11), "rev");
    assert.equal(slashToken("line\n/", 6), "");
    assert.equal(slashToken("src/main.go", 11), undefined);
    assert.equal(slashToken("/review now", 11), undefined);
    // Only what is before the caret counts.
    assert.equal(slashToken("/review now", 3), "re");
  });

  it("finds an @ mention before the caret", () => {
    assert.equal(mentionToken("look at @src/ma", 15), "src/ma");
    assert.equal(mentionToken("mail me@x.com", 13), undefined);
    assert.equal(mentionToken("@", 1), "");
  });

  it("replaces the token in place and keeps the rest", () => {
    const next = replaceToken("fix @ma then test", 7, "ma", "@src/main.go ");
    assert.equal(next.text, "fix @src/main.go  then test");
    assert.equal(next.caret, 17);
  });

  it("wraps Up and Down at both ends", () => {
    assert.equal(wrapIndex(0, -1, 3), 2);
    assert.equal(wrapIndex(2, 1, 3), 0);
    assert.equal(wrapIndex(1, 1, 3), 2);
    assert.equal(wrapIndex(0, 1, 0), 0);
  });

  it("ranks commands by name before description and caps the list", () => {
    const cmds = [
      { name: "compact", description: "Summarise the review so far" },
      { name: "review", description: "Review a pull request" },
      { name: "init", description: "Set up review rules" },
    ];
    assert.deepEqual(
      rankCommands("rev", cmds).map((c) => c.name),
      ["review", "compact", "init"]
    );
    assert.equal(rankCommands("", cmds).length, 3);
    const many = Array.from({ length: 80 }, (_, i) => ({ name: `c${i}` }));
    assert.equal(rankCommands("", many).length, 50);
  });

  it("ranks paths on the file name first and caps at 30", () => {
    const files = ["docs/main-notes.md", "src/app/main.go", "src/domain/thing.go", "main.go"];
    assert.deepEqual(rankPaths("main", files).slice(0, 2), ["main.go", "src/app/main.go"]);
    assert.equal(rankPaths("dom", files)[0], "src/domain/thing.go");
    assert.deepEqual(rankPaths("zzz", files), []);
    const many = Array.from({ length: 100 }, (_, i) => `f${i}.ts`);
    assert.equal(rankPaths("f", many).length, 30);
  });
});
