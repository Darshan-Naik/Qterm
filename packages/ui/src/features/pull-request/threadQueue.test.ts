import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatQueuedThreadsBrief } from "./threadQueueBrief.ts";

describe("formatQueuedThreadsBrief", () => {
  it("formats selected review threads into a structured agent brief", () => {
    const brief = formatQueuedThreadsBrief(
      {
        number: 42,
        title: "Tighten parser",
        headRefName: "feat/parser",
        baseRefName: "main",
      },
      [
        {
          id: "t1",
          path: "src/parser.ts",
          line: 18,
          side: "right",
          resolved: false,
          outdated: false,
          canResolve: true,
          canReply: true,
          diffHunk: "@@ -15,4 +15,5 @@\n const a = 1;\n+const b = 2;",
          comments: [
            {
              id: "c1",
              kind: "review-comment",
              author: "alice",
              body: "Rename `b` to something descriptive.",
              createdAt: "2026-01-01T00:00:00Z",
              url: "",
              canEdit: false,
              canDelete: false,
              canReact: false,
              reactions: [],
            },
          ],
        },
      ]
    );
    assert.ok(brief.includes("1 selected review conversation on PR #42"));
    assert.ok(brief.includes("`src/parser.ts:18`"));
    assert.ok(brief.includes("+const b = 2;"));
    assert.ok(brief.includes("**alice**: Rename `b` to something descriptive."));
  });
});
