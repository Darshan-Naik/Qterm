import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { tidyGitHubMarkdown } from "./githubMarkdown.ts";

describe("tidyGitHubMarkdown", () => {
  it("drops template comments and light HTML", () => {
    assert.equal(
      tidyGitHubMarkdown("## Summary\n<!-- fill me -->\nHi<br>there\n\n\n\n<details><summary>More</summary>x</details>"),
      "## Summary\n\nHi\nthere\n\nMorex"
    );
  });

  it("turns task lists and images into things the renderer shows", () => {
    assert.equal(tidyGitHubMarkdown("- [ ] todo\n- [x] done"), "- ☐ todo\n- ☑ done");
    assert.equal(tidyGitHubMarkdown("![shot](https://x/y.png)"), "[shot](https://x/y.png)");
  });
});
