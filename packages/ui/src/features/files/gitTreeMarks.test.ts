import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildFileTreeGitMarks } from "./gitTreeMarks.ts";
import type { GitSnapshot } from "../git/types.ts";

function snap(files: GitSnapshot["files"], path = "/repo"): GitSnapshot {
  return {
    path,
    isRepo: true,
    branch: "main",
    dirty: files.length > 0,
    ahead: 0,
    behind: 0,
    upstream: "",
    hasRemote: false,
    head: "abc",
    inProgress: "",
    stashCount: 0,
    files,
  };
}

describe("buildFileTreeGitMarks", () => {
  it("maps file status letters and aggregates folder counts with highest-priority tone", () => {
    const marks = buildFileTreeGitMarks(
      snap([
        { path: "src/app.ts", code: " M", staged: false, unstaged: true },
        { path: "src/new.ts", code: "??", staged: false, unstaged: true },
        { path: "src/nested/gone.ts", code: " D", staged: false, unstaged: true },
        { path: "README.md", code: "M ", staged: true, unstaged: false },
      ]),
      "/repo",
    );

    assert.equal(marks.files.get("src/app.ts"), "M");
    assert.equal(marks.files.get("src/new.ts"), "U");
    assert.equal(marks.files.get("src/nested/gone.ts"), "D");
    assert.equal(marks.files.get("README.md"), "M");

    assert.deepEqual(marks.folders.get("src"), { count: 3, tone: "text-git-modified" });
    assert.deepEqual(marks.folders.get("src/nested"), { count: 1, tone: "text-git-deleted" });
  });

  it("prioritizes conflicts over other folder tones and respects subfolder roots", () => {
    const marks = buildFileTreeGitMarks(
      snap(
        [
          { path: "apps/web/src/a.ts", code: "UU", staged: false, unstaged: true, conflicted: true },
          { path: "apps/web/src/b.ts", code: "??", staged: false, unstaged: true },
          { path: "apps/api/main.go", code: " M", staged: false, unstaged: true },
        ],
        "/repo",
      ),
      "/repo/apps/web",
    );

    assert.equal(marks.files.get("src/a.ts"), "!");
    assert.equal(marks.files.get("src/b.ts"), "U");
    assert.equal(marks.files.has("apps/api/main.go"), false);
    assert.deepEqual(marks.folders.get("src"), { count: 2, tone: "text-git-conflict" });
  });
});
