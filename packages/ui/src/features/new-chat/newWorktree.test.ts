import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { branchFromPrompt, canMakeWorktree, newWorktreeBranch, NO_NEW_WORKTREE, worktreeError } from "./newWorktree.ts";

describe("a worktree from the New tab", () => {
  it("is for a session or a team, in a repository with a branch", () => {
    const git = { isRepo: true, branch: "main" };
    assert.equal(canMakeWorktree("session", git), true);
    assert.equal(canMakeWorktree("orchestrator", git), true);
    assert.equal(canMakeWorktree("schedule", git), false);
    assert.equal(canMakeWorktree("bot", git), false);
    assert.equal(canMakeWorktree("session", { isRepo: true, branch: "" }), false);
    assert.equal(canMakeWorktree("session", undefined), false);
  });

  it("names its branch after the prompt's first line", () => {
    assert.equal(branchFromPrompt("\n  Fix the login redirect!\nand more"), "fix-the-login-redirect");
    assert.equal(branchFromPrompt("Café menü"), "cafe-menu");
    assert.equal(branchFromPrompt("?!"), "");
    assert.equal(
      branchFromPrompt("Rewrite the whole settings page so that it loads twice as fast"),
      "rewrite-the-whole-settings-page-so-that"
    );
  });

  it("takes what was typed over the prompt, and says when that is no branch", () => {
    assert.equal(newWorktreeBranch("Fix it", { on: true, branch: "feat/log in" }), "feat/log-in");
    assert.equal(newWorktreeBranch("Fix it", { on: true, branch: " " }), "");
    assert.equal(newWorktreeBranch("Fix it", NO_NEW_WORKTREE), "fix-it");
    assert.match(newWorktreeBranch("", NO_NEW_WORKTREE, 123_456), /^wt-[a-z0-9]+$/);
  });

  it("finds the reason in what git printed", () => {
    assert.equal(
      worktreeError("Preparing worktree (new branch 'x')\nfatal: a branch named 'x' already exists\n"),
      "A branch named 'x' already exists"
    );
    assert.equal(worktreeError("Not a valid branch name."), "Not a valid branch name.");
    assert.equal(worktreeError("Preparing worktree"), "Couldn't create the worktree.");
  });
});
