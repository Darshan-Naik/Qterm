import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createPullRequestBrief } from "./createBrief.ts";

const pr = { cwd: "/w/app", branch: "fix/a", base: "main", draft: false };

describe("createPullRequestBrief", () => {
  it("names the branch, the base and the steps in order", () => {
    const text = createPullRequestBrief(pr);
    assert.match(text, /- Branch: fix\/a\n- Base branch: main\n/);
    assert.match(text, /1\. Commit what is uncommitted/);
    assert.match(text, /3\. Open a pull request into main/);
    assert.doesNotMatch(text, /Create a new branch|Title:|Description to start from/);
  });

  it("asks for a branch first when the work sits on the base", () => {
    assert.match(createPullRequestBrief({ ...pr, branch: "main" }), /1\. Create a new branch/);
  });

  it("passes on what was already written", () => {
    const text = createPullRequestBrief({ ...pr, draft: true, title: " Fix a ", body: "Because." });
    assert.match(text, /- Title: Fix a\n/);
    assert.match(text, /Description to start from:\n\nBecause\.\n/);
    assert.match(text, /Open a draft pull request/);
  });
});
