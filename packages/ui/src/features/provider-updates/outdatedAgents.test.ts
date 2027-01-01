import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { agentsToPrompt, versionPair } from "./outdatedAgents.ts";
import type { ProviderUpdate } from "./types.ts";

const old: ProviderUpdate = {
  adapterId: "a",
  displayName: "A",
  enabled: true,
  installed: true,
  installMethod: "native",
  currentVersion: "2.1.300",
  latestVersion: "2.1.358",
  minVersion: "2.1.335",
  status: "required-update",
  canAutoUpdate: true,
  checkedAt: 100,
  checking: false,
  run: { status: "idle" },
};

describe("agentsToPrompt", () => {
  it("warns once for a pair of versions, and again when one moves", () => {
    assert.equal(agentsToPrompt([old], {}, 50).length, 1);
    const said = { a: versionPair(old) };
    assert.equal(agentsToPrompt([old], said, 50).length, 0);
    assert.equal(agentsToPrompt([{ ...old, minVersion: "2.2.0" }], said, 50).length, 1);
  });

  it("leaves out what the user can't or needn't act on", () => {
    const quiet: Partial<ProviderUpdate>[] = [
      { status: "update-available" },
      { enabled: false },
      { installed: false },
      { latestVersion: "2.1.300" },
      { checkedAt: 10 },
      { checkedAt: undefined },
      { run: { status: "running" } },
    ];
    for (const patch of quiet) {
      assert.equal(agentsToPrompt([{ ...old, ...patch }], {}, 50).length, 0, JSON.stringify(patch));
    }
  });

  it("still warns when the newest version isn't known", () => {
    assert.equal(agentsToPrompt([{ ...old, latestVersion: undefined }], {}, 50).length, 1);
  });
});
