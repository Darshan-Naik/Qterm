import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { searchSettings } from "./searchSettings.ts";
import type { SettingNeed } from "./settingsCatalog.ts";

const ALL = new Set<SettingNeed>(["notch", "openAtLogin", "notifications", "dictation", "passwords", "releaseChannel"]);
const first = (query: string) => searchSettings(query, ALL)[0]?.label;

describe("searchSettings", () => {
  it("finds a setting by its name and by everyday words for it", () => {
    assert.equal(first("motion"), "Motion");
    assert.equal(first("sleep"), "Keep awake");
    assert.equal(first("spinner"), "Activity");
    assert.equal(first("zsh"), "Default shell");
    assert.equal(first("DARK"), "Theme");
  });

  it("finds pages too, and puts a name before a mention", () => {
    assert.deepEqual(searchSettings("shortcuts", ALL)[0], { ...searchSettings("shortcuts", ALL)[0], label: "Shortcuts", rowId: null });
    assert.equal(first("mcp"), "MCP servers");
  });

  it("wants every word, each at the start of one", () => {
    assert.equal(first("font size"), "Code font size");
    assert.deepEqual(searchSettings("font nonsense", ALL), []);
    // "api" is scattered through "app updates when idle"; that is not a match.
    assert.deepEqual(searchSettings("api", ALL), []);
    assert.deepEqual(searchSettings("  ", ALL), []);
  });

  it("leaves out what this Mac doesn't have", () => {
    assert.equal(first("notch"), "Notch");
    assert.deepEqual(searchSettings("notch", new Set()), []);
  });
});
