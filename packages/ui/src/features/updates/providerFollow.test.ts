import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ProviderUpdate } from "../provider-updates/types.ts";
import { providerFollower } from "./providerFollow.ts";

const p = (displayName: string, status: string, message = "", afterAppUpdate = true) =>
  ({ adapterId: displayName, displayName, run: { status, message, afterAppUpdate } }) as unknown as ProviderUpdate;

describe("providerFollower", () => {
  it("says nothing of updates nobody restarted for", () => {
    const f = providerFollower();
    assert.equal(f.next([p("A", "running", "", false)]), null);
    assert.equal(f.next([p("A", "succeeded", "", false)]), null);
  });

  it("speaks only when its words change, then says how it went", () => {
    const f = providerFollower();
    assert.deepEqual(f.next([p("A", "running"), p("B", "queued")]), { kind: "progress", title: "Updating 2 providers…" });
    assert.equal(f.next([p("A", "running", "50%"), p("B", "queued")]), null);
    assert.deepEqual(f.next([p("A", "succeeded"), p("B", "running")]), { kind: "progress", title: "Updating B…" });
    assert.deepEqual(f.next([p("A", "succeeded"), p("B", "succeeded")]), {
      kind: "done",
      ok: true,
      title: "A, B are up to date",
    });
    assert.equal(f.next([p("A", "succeeded"), p("B", "succeeded")]), null);
  });

  it("names what failed, with why when it is one", () => {
    const f = providerFollower();
    f.next([p("A", "running")]);
    assert.deepEqual(f.next([p("A", "failed", "No network")]), {
      kind: "done",
      ok: false,
      title: "Couldn't update A",
      description: "No network",
    });
  });

  it("goes quietly when nothing changed, or once it was closed", () => {
    const f = providerFollower();
    f.next([p("A", "running")]);
    assert.deepEqual(f.next([p("A", "unchanged")]), { kind: "gone" });
    f.next([p("A", "running")]);
    f.close();
    assert.equal(f.next([p("A", "running"), p("B", "running")]), null);
    assert.equal(f.next([p("A", "succeeded"), p("B", "succeeded")]), null);
  });
});
