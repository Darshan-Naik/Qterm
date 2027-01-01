import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { autoUpdatedMessage, latestFor, updatablePlugins } from "./pluginUpdateModel.ts";

describe("pluginUpdateModel", () => {
  const infos = [
    { ref: "a@m", latestVersion: "1.1.0", updateAvailable: true },
    { ref: "b@m", latestVersion: "1.0.0", updateAvailable: false },
    { ref: "c@m", latestVersion: "", updateAvailable: true },
  ];

  it("offers only updates with a named version", () => {
    assert.deepEqual(
      updatablePlugins(infos).map((i) => i.ref),
      ["a@m"],
    );
    assert.equal(latestFor(infos, "a@m"), "1.1.0");
    assert.equal(latestFor(infos, "c@m"), undefined);
    assert.equal(latestFor(undefined, "a@m"), undefined);
  });

  it("words the background update toast", () => {
    assert.equal(autoUpdatedMessage({ displayName: "X", plugins: ["a"] }), "Updated 1 plugin for X");
    assert.equal(autoUpdatedMessage({ displayName: "X", plugins: ["a", "b"] }), "Updated 2 plugins for X");
  });
});
