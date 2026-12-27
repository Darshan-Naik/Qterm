import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { downloadPercent, pluginRefreshToast, readyHint, updateBadge, updateButtonLabel } from "./updateCopy.ts";

const update = (partial: Record<string, unknown> = {}) => ({
  status: "idle",
  checking: false,
  canInstall: true,
  bytes: 0,
  total: 0,
  ...partial,
});
const resting = { installing: false, providersRunning: false };

describe("updateButtonLabel", () => {
  it("is there only once an update is a restart away", () => {
    for (const status of ["idle", "available", "downloading", "error", "updated"]) {
      assert.equal(updateButtonLabel(update({ status }), resting), null, status);
    }
    assert.equal(updateButtonLabel(null, resting), null);
    assert.equal(updateButtonLabel(update({ status: "ready" }), resting), "Update");
    assert.equal(updateButtonLabel(update({ status: "ready", canInstall: false }), resting), null);
  });

  it("follows a click through to the restart", () => {
    const clicked = { installing: true, providersRunning: false };
    assert.equal(updateButtonLabel(update({ status: "downloading", bytes: 1, total: 4 }), clicked), "Downloading 25%");
    assert.equal(updateButtonLabel(update({ status: "installing" }), { installing: true, providersRunning: true }), "Updating…");
    assert.equal(updateButtonLabel(update({ status: "installing" }), resting), "Restarting…");
  });
});

describe("updateBadge", () => {
  it("keeps a ready update ahead of a failed or running check", () => {
    const now = { installing: false, failed: true };
    assert.equal(updateBadge(update({ status: "ready", checking: true }), now).label, "Ready to install");
    assert.equal(updateBadge(update({ checking: true }), now).tone, "error");
    assert.equal(updateBadge(update({ checking: true }), { ...now, failed: false }).label, "Checking");
    assert.equal(updateBadge(update(), { ...now, failed: false }).label, "Up to date");
  });
});

describe("update words", () => {
  it("counts whole percents", () => {
    assert.equal(downloadPercent(5, 0), 0);
    assert.equal(downloadPercent(1, 3), 33);
    assert.equal(downloadPercent(9, 3), 100);
  });

  it("says when providers come along", () => {
    assert.match(readyHint("2.6.0", 0), /^Qterm 2\.6\.0 is ready/);
    assert.match(readyHint("2.6.0", 1), /1 provider update/);
    assert.match(readyHint("2.6.0", 2), /2 provider updates/);
  });

  it("names the agents whose plugins were refreshed", () => {
    assert.equal(pluginRefreshToast([" "]), null);
    assert.match(pluginRefreshToast(["A"])!.description, /^A now has/);
    assert.match(pluginRefreshToast(["A", "B", "C"])!.description, /^A, B, and C now have/);
  });
});
