import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { FindHandlerRegistry } from "./findControllerCore.ts";
import { resolveFileGitTarget } from "../features/files/fileGitTarget.ts";

describe("FindHandlerRegistry", () => {
  let reg: FindHandlerRegistry;

  beforeEach(() => {
    reg = new FindHandlerRegistry();
  });

  it("prefers the most recently registered handler for a surface", () => {
    const calls: string[] = [];
    const off1 = reg.register("editor", () => {
      calls.push("first");
      return true;
    });
    const off2 = reg.register("editor", () => {
      calls.push("second");
      return true;
    });

    assert.equal(reg.trySurface("editor"), true);
    assert.deepEqual(calls, ["second"]);

    off2();
    assert.equal(reg.trySurface("editor"), true);
    assert.deepEqual(calls, ["second", "first"]);
    off1();
  });

  it("respects requireActive and isActive guards for browser find", () => {
    let focused = false;
    let opened = 0;
    reg.register(
      "browser",
      () => {
        opened += 1;
        return true;
      },
      () => focused,
    );

    assert.equal(reg.trySurface("browser", true), false);
    assert.equal(opened, 0);

    focused = true;
    assert.equal(reg.trySurface("browser", true), true);
    assert.equal(opened, 1);
  });

  it("debounces duplicate triggers within the dedup window", () => {
    assert.equal(reg.shouldDebounce(1000, 40), false);
    assert.equal(reg.shouldDebounce(1020, 40), true);
    assert.equal(reg.shouldDebounce(1050, 40), false);
  });
});

describe("resolveFileGitTarget", () => {
  const projects = [
    { id: "p1", path: "/Users/dev/repo" },
    { id: "p2", path: "/Users/dev/repo/nested" },
  ];

  it("resolves project-relative files", () => {
    assert.deepEqual(resolveFileGitTarget({ projectId: "p1", path: "src/index.ts" }, projects), {
      projectId: "p1",
      repoPath: "/Users/dev/repo",
      relPath: "src/index.ts",
    });
  });

  it("resolves absolute files to the most specific registered project", () => {
    assert.deepEqual(
      resolveFileGitTarget({ projectId: null, path: "/Users/dev/repo/nested/src/a.ts" }, projects),
      {
        projectId: "p2",
        repoPath: "/Users/dev/repo/nested",
        relPath: "src/a.ts",
      },
    );
  });

  it("falls back to dirname/basename for unregistered repos or worktrees", () => {
    assert.deepEqual(
      resolveFileGitTarget({ projectId: null, path: "/tmp/other-repo/pkg/main.go" }, projects),
      {
        projectId: "",
        repoPath: "/tmp/other-repo/pkg",
        relPath: "main.go",
      },
    );
  });
});
