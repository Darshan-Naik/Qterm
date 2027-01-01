import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  formatVersion,
  isBehind,
  sortProviders,
  updatable,
} from "./providerUpdateModel.ts";
import type { ProviderUpdate } from "./types.ts";

const base: ProviderUpdate = {
  adapterId: "a",
  displayName: "A",
  enabled: true,
  installed: true,
  installMethod: "npm",
  status: "update-available",
  canAutoUpdate: true,
  checking: false,
  run: { status: "idle" },
};

describe("providerUpdateModel", () => {
  it("formats versions", () => {
    assert.equal(formatVersion("1.2.3"), "v1.2.3");
    assert.equal(formatVersion(""), "");
  });

  it("finds what one click can update", () => {
    const list: ProviderUpdate[] = [
      base,
      { ...base, adapterId: "b", canAutoUpdate: false },
      { ...base, adapterId: "c", enabled: false },
      { ...base, adapterId: "d", status: "up-to-date" },
      { ...base, adapterId: "e", status: "required-update" },
    ];
    assert.deepEqual(
      updatable(list).map((p) => p.adapterId),
      ["a", "e"],
    );
    assert.equal(isBehind({ ...base, status: "unknown" }), false);
  });

  it("puts enabled providers first", () => {
    const list = [{ ...base, adapterId: "x", enabled: false }, base];
    assert.deepEqual(
      sortProviders(list).map((p) => p.adapterId),
      ["a", "x"],
    );
  });
});
