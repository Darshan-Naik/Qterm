import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  fileIndex,
  matchPullRequests,
  pullRequestEmptyNote,
  rankCommands,
  rankNamed,
  readTrigger,
  replaceTyped,
  wrapIndex,
} from "./promptMatch.ts";

const typed = (before: string) => {
  const t = readTrigger(before);
  return t && [t.sign, t.query];
};

describe("readTrigger", () => {
  it("finds a command at the start or after whitespace only", () => {
    assert.deepEqual(typed("/rev"), ["/", "rev"]);
    assert.deepEqual(typed("please /rev"), ["/", "rev"]);
    assert.deepEqual(typed("line\n/"), ["/", ""]);
    assert.equal(typed("src/main.go"), null);
    assert.equal(typed("/review now"), null);
  });

  it("finds what is named after @, which may have spaces", () => {
    assert.deepEqual(typed("look at @src/ma"), ["@", "src/ma"]);
    assert.deepEqual(typed("ask @claude opus 5"), ["@", "claude opus 5"]);
    assert.deepEqual(typed("@"), ["@", ""]);
    assert.equal(typed("mail me@x.com"), null);
    assert.equal(typed("@ alone"), null);
    assert.equal(typed("@one\ntwo"), null);
  });

  it("finds a pull request after #", () => {
    assert.deepEqual(typed("see #12"), ["#", "12"]);
    assert.equal(typed("## Heading"), null);
    assert.equal(typed("a.md#L3"), null);
  });

  it("says where the sign is", () => {
    const before = "fix @ma";
    const next = replaceTyped("fix @ma then test", readTrigger(before)!, before.length, "@src/main.go");
    assert.deepEqual(next, { text: "fix @src/main.go then test", caret: 16 });
  });
});

describe("prompt menu matching", () => {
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
    assert.equal(rankCommands("rev", cmds)[0].name, "review");
    assert.equal(rankCommands("rev", cmds).length, 3);
    assert.equal(rankCommands("", cmds).length, 3);
    assert.equal(rankCommands("", Array.from({ length: 80 }, (_, i) => ({ name: `c${i}` }))).length, 50);
  });

  it("ranks paths on the file name first", () => {
    const search = fileIndex(["docs/main-notes.md", "src/app/main.go", "src/domain/thing.go", "main.go"]);
    const paths = (query: string) => search(query).map((hit) => hit.item);
    assert.deepEqual(paths("main.go").slice(0, 2), ["main.go", "src/app/main.go"]);
    assert.equal(paths("thing")[0], "src/domain/thing.go");
    assert.deepEqual(paths("zzz"), []);
  });

  it("takes several words only as the start of a name", () => {
    const items = [{ name: "Fix login page" }, { name: "Login fixes" }];
    const keys = [{ text: (i: { name: string }) => i.name }];
    const names = (query: string) => rankNamed(query, items, keys, 5).map((hit) => hit.item.name);
    assert.deepEqual(names("fix log"), ["Fix login page"]);
    assert.deepEqual(names("login page and more"), []);
    assert.equal(names("login").length, 2);
  });

  it("finds pull requests by number and by title", () => {
    const prs = [
      { number: 12, title: "Fix login" },
      { number: 125, title: "Tidy up" },
      { number: 7, title: "Bump to 12" },
    ];
    assert.deepEqual(matchPullRequests("12", prs).map((p) => p.number), [12, 125, 7]);
    assert.deepEqual(matchPullRequests("log", prs).map((p) => p.number), [12]);
    assert.equal(matchPullRequests("", prs).length, 3);
  });

  it("reports empty state when an active query matches no pull requests", () => {
    assert.equal(
      pullRequestEmptyNote({ folder: "", query: "", matchedCount: 0, hasData: false, available: false, isFetching: false }),
      "Pick a project to tag pull requests"
    );
    assert.equal(
      pullRequestEmptyNote({ folder: "/repo", query: "", matchedCount: 0, hasData: false, available: false, isFetching: true }),
      "Loading pull requests…"
    );
    assert.equal(
      pullRequestEmptyNote({ folder: "/repo", query: "999", matchedCount: 0, hasData: true, available: true, isFetching: false }),
      "No matching pull requests"
    );
    assert.equal(
      pullRequestEmptyNote({ folder: "/repo", query: "12", matchedCount: 1, hasData: true, available: true, isFetching: false }),
      null
    );
  });
});
