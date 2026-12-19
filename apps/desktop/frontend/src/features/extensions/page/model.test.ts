import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { CatalogEntry, ExtensionInfo } from "../types";
import { buildItems, catalogHasUpdate, kindOf, matchesQuery, summarize } from "./model.ts";

const info = (over: Partial<ExtensionInfo>): ExtensionInfo => ({
  id: "a",
  name: "A",
  version: "1.0.0",
  description: "",
  author: "",
  enabled: true,
  source: { kind: "catalog", location: "a", sha: "old" },
  capabilities: [],
  granted: [],
  pending: [],
  background: "none",
  contributes: {},
  logs: [],
  autoUpdate: true,
  hasMain: false,
  rev: 1,
  ...over,
});

const entry = (id: string, sha: string, version = "1.0.0"): CatalogEntry => ({
  folder: id,
  sha,
  manifest: { id, name: id.toUpperCase(), version, capabilities: [], contributes: { themes: [{} as never, {} as never], panels: [{} as never] } },
  screenshots: ["/catalog/x.png"],
  hasReadme: false,
});

describe("extensions page model", () => {
  it("merges installed with the catalog and flags updates", () => {
    const items = buildItems([info({})], [entry("a", "new"), entry("b", "s")], { url: "http://h", token: "t" });
    assert.deepEqual(items.map((i) => i.id), ["a", "b"]);
    assert.equal(items[0].update, true);
    assert.equal(items[1].installed, null);
    assert.equal(items[1].screenshots[0], "http://h/catalog/x.png?token=t");
  });

  it("compares a bundled install by version", () => {
    const ext = info({ source: { kind: "builtin", location: "a" }, version: "1.0.0" });
    assert.equal(catalogHasUpdate(entry("a", "s", "1.0.0"), ext), false);
    assert.equal(catalogHasUpdate(entry("a", "s", "1.1.0"), ext), true);
    assert.equal(catalogHasUpdate(entry("a", "s", "9"), info({ source: { kind: "zip", location: "x" } })), false);
  });

  it("searches name, id, description and author", () => {
    const [item] = buildItems([info({ author: "Jo Doe" })], [], { url: "", token: "" });
    assert.equal(matchesQuery(item, "jo d"), true);
    assert.equal(matchesQuery(item, "zzz"), false);
  });

  it("summarizes what it adds", () => {
    const m = entry("b", "s").manifest;
    assert.equal(summarize(m), "2 themes · 1 panel");
    assert.equal(kindOf(m), "Theme");
  });

  it("names fonts set outside a theme", () => {
    const m = { id: "f", name: "F", version: "1", capabilities: [], contributes: { fonts: { sans: "Inter" }, styles: [{ file: "a.css" }] } };
    assert.equal(summarize(m), "1 stylesheet · fonts");
    assert.equal(kindOf(m), "Fonts");
  });
});
