import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ProjectInfo, SessionInfo } from "../store/types.ts";
import {
  checkoutFolder,
  checkoutId,
  checkoutInFront,
  checkoutOfFile,
  gitFolder,
  projectCheckout,
  splitCheckoutId,
  tabCheckout,
} from "./checkout.ts";
import { panelTabId } from "./panelTabs.ts";

const session = (id: string, projectId: string, cwd: string, worktree?: string) =>
  ({ id, name: id, projectId, cwd, worktree }) as SessionInfo;

const state = {
  projects: [
    { id: "p", name: "p", path: "/w/repo" },
    { id: "q", name: "q", path: "/w/other/" },
  ] as ProjectInfo[],
  sessions: [
    session("main", "p", "/w/repo"),
    session("feat", "p", "/w/repo/.worktree/feat/apps", "/w/repo/.worktree/feat"),
    session("far", "p", "/elsewhere/far", "/elsewhere/far"),
    session("nested", "p", "/w/repo/vendor/lib"),
    session("home", "", "/Users/me"),
  ],
  activeScope: "p",
  activeCheckout: null as string | null,
  focusedSessionId: null as string | null,
  lastSessionId: null as string | null,
};
const FEAT = "p:/w/repo/.worktree/feat";

describe("checkout ids", () => {
  it("is the project's id for its own folder", () => {
    assert.equal(checkoutId("p"), "p");
    assert.equal(checkoutId("p", "/w/repo/.worktree/feat/"), FEAT);
    assert.deepEqual(splitCheckoutId("p"), { projectId: "p", worktree: "" });
    assert.deepEqual(splitCheckoutId("p:/a:b"), { projectId: "p", worktree: "/a:b" });
  });

  it("knows its folder", () => {
    assert.equal(checkoutFolder("q", state.projects), "/w/other");
    assert.equal(checkoutFolder(FEAT, state.projects), "/w/repo/.worktree/feat");
    assert.equal(checkoutFolder("gone:/w/repo", state.projects), "");
  });
});

describe("checkoutInFront", () => {
  it("follows the focused session", () => {
    assert.equal(checkoutInFront({ ...state, focusedSessionId: "main", activeCheckout: FEAT }), "p");
    assert.equal(checkoutInFront({ ...state, focusedSessionId: "feat" }), FEAT);
    assert.equal(checkoutInFront({ ...state, focusedSessionId: "home" }), null);
  });

  it("is the one picked in the sidebar with no session in front", () => {
    assert.equal(checkoutInFront(state), "p");
    assert.equal(checkoutInFront({ ...state, activeCheckout: FEAT, focusedSessionId: "new-tab" }), FEAT);
    // Picked before the user went to another project.
    assert.equal(checkoutInFront({ ...state, activeCheckout: FEAT, activeScope: "q" }), "q");
    assert.equal(checkoutInFront({ ...state, activeScope: "_default" }), null);
  });

  it("doesn't carry one project's worktree over to another", () => {
    const s = { ...state, focusedSessionId: "feat" };
    assert.equal(projectCheckout(s, "p"), FEAT);
    assert.equal(projectCheckout(s, "q"), "q");
    // Picked in p's list while a session of q is still in front.
    const other = { ...state, sessions: [session("q1", "q", "/w/other")], focusedSessionId: "q1", activeCheckout: FEAT };
    assert.equal(projectCheckout(other, "p"), FEAT);
    assert.equal(checkoutInFront(other), "q");
  });
});

describe("gitFolder", () => {
  it("is the root of the session's worktree, or the repository it is in", () => {
    assert.equal(gitFolder(state, "p", "feat"), "/w/repo/.worktree/feat");
    assert.equal(gitFolder(state, "p", "nested"), "/w/repo/vendor/lib");
    assert.equal(gitFolder(state, "p", "main"), "/w/repo");
  });

  it("is the picked worktree with no session", () => {
    assert.equal(gitFolder({ ...state, activeCheckout: FEAT }, "p", null), "/w/repo/.worktree/feat");
    assert.equal(gitFolder({ ...state, activeCheckout: FEAT }, "q", null), "/w/other");
    assert.equal(gitFolder(state, "gone", null), "");
  });
});

describe("checkoutOfFile", () => {
  it("finds the deepest checkout a file is in", () => {
    assert.deepEqual(checkoutOfFile("/w/repo/src/a.ts", state), { checkout: "p", path: "src/a.ts" });
    assert.deepEqual(checkoutOfFile("/w/repo/.worktree/feat/src/a.ts", state), { checkout: FEAT, path: "src/a.ts" });
    assert.deepEqual(checkoutOfFile("/elsewhere/far/a.ts", state), { checkout: "p:/elsewhere/far", path: "a.ts" });
    assert.equal(checkoutOfFile("/elsewhere/b.ts", state), null);
  });

  it("knows the app's worktrees with no session in them", () => {
    assert.deepEqual(checkoutOfFile("/w/repo/.worktree/idle/a.ts", state), {
      checkout: "p:/w/repo/.worktree/idle",
      path: "a.ts",
    });
    assert.deepEqual(checkoutOfFile("/w/repo/.worktree/notes.md", state), { checkout: "p", path: ".worktree/notes.md" });
  });
});

describe("a file or a diff in front", () => {
  const file = (repoPath?: string) => panelTabId({ kind: "file", projectId: "p", repoPath, path: "a.ts" });
  const loose = panelTabId({ kind: "file", projectId: null, path: "/tmp/a.ts" });
  const nested = panelTabId({ kind: "diff", projectId: "p", repoPath: "/w/repo/vendor/lib", path: "a.ts", staged: false });

  it("is in the checkout its tab says", () => {
    assert.equal(tabCheckout(file(), state), "p");
    assert.equal(tabCheckout(file("/w/repo/.worktree/feat"), state), FEAT);
    assert.equal(tabCheckout(file("/gone/tree"), state), "p:/gone/tree");
    assert.equal(tabCheckout(nested, state), "p");
    assert.equal(tabCheckout(loose, state), null);
    assert.equal(tabCheckout("main", state), null);
  });

  it("is what everything follows, and where git works", () => {
    const s = { ...state, focusedSessionId: file("/w/repo/.worktree/feat"), lastSessionId: "main" };
    assert.equal(checkoutInFront(s), FEAT);
    assert.equal(gitFolder(s, "p", s.focusedSessionId), "/w/repo/.worktree/feat");
    assert.equal(gitFolder(s, "p", nested), "/w/repo/vendor/lib");
    const own = { ...state, focusedSessionId: file(), lastSessionId: "feat" };
    assert.equal(checkoutInFront(own), "p");
    assert.equal(gitFolder(own, "p", own.focusedSessionId), "/w/repo");
  });

  it("leaves things where they were when it is in no project", () => {
    const s = { ...state, focusedSessionId: loose, lastSessionId: "feat", activeCheckout: FEAT };
    assert.equal(checkoutInFront(s), FEAT);
    assert.equal(gitFolder(s, "p", loose), "/w/repo/.worktree/feat");
  });
});
