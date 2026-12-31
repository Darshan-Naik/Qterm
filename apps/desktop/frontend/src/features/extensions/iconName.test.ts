import { test } from "node:test";
import assert from "node:assert/strict";
import { iconComponentName } from "./iconName.ts";

test("every way of writing an icon's name leads to its component", () => {
  for (const name of ["git-pull-request", "git_pull_request", "gitPullRequest", "GitPullRequest", " git pull request "]) {
    assert.equal(iconComponentName(name), "GitPullRequest");
  }
  assert.equal(iconComponentName("building-2"), "Building2");
  assert.equal(iconComponentName("arrow-down-0-1"), "ArrowDown01");
  assert.equal(iconComponentName(""), "");
});
