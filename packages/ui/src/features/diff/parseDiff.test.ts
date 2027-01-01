import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseDiff, reuseUnchanged } from "./parseDiff.ts";

const SAMPLE = `diff --git a/foo.ts b/foo.ts
index 1111111..2222222 100644
--- a/foo.ts
+++ b/foo.ts
@@ -1,3 +1,4 @@
 line one
-line two
+line two edited
+line three
 line four
diff --git a/new.txt b/new.txt
new file mode 100644
index 0000000..3333333
--- /dev/null
+++ b/new.txt
@@ -0,0 +1,1 @@
+hello
`;

describe("parseDiff", () => {
  it("parses modified and added files", () => {
    const files = parseDiff(SAMPLE);
    assert.equal(files.length, 2);
    assert.equal(files[0].path, "foo.ts");
    assert.equal(files[0].status, "modified");
    assert.equal(files[0].additions, 2);
    assert.equal(files[0].deletions, 1);
    assert.equal(files[1].path, "new.txt");
    assert.equal(files[1].status, "added");
    assert.equal(files[1].additions, 1);
  });

  it("reuses unchanged file objects", () => {
    const first = parseDiff(SAMPLE);
    const second = parseDiff(SAMPLE);
    const reused = reuseUnchanged(first, second);
    assert.equal(reused[0], first[0]);
    assert.equal(reused[1], first[1]);
  });
});
