import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { SETTINGS, settingRowId } from "./settingsCatalog.ts";

// Every row of Settings and every entry of the catalog go together, or the
// search finds what isn't there, or misses what is. Read from the sources, as
// rows are drawn by several features.

const features = join(dirname(fileURLToPath(import.meta.url)), "..");
const sources = ["settings", "updates", "provider-updates", "plugin-updates", "browser-passwords", "machines", "worktrees", "shared-mcp"].flatMap((feature) =>
  readdirSync(join(features, feature), { recursive: true, encoding: "utf8" })
    .filter((name) => /\.tsx?$/.test(name) && !name.includes(".test.") && !name.endsWith("settingsCatalog.ts"))
    .map((name) => ({ name: `${feature}/${name}`, text: readFileSync(join(features, feature, name), "utf8") })),
);

/** The props of each row: up to the first `>` that isn't an arrow's. */
function rowTags(text: string): string[] {
  return [...text.matchAll(/<(?:SettingRow|SettingSwitchRow)\b/g)].map(({ index }) => {
    const end = /[^=]>/.exec(text.slice(index));
    return text.slice(index, index + (end ? end.index + 1 : 400));
  });
}

describe("the settings catalog", () => {
  it("has every row with a name of its own", () => {
    const offenders = sources.flatMap(({ name, text }) =>
      rowTags(text)
        .filter((tag) => /(?<!aria-)\btitle="/.test(tag))
        .map((tag) => `${name}: ${tag.slice(0, 80).replace(/\s+/g, " ")}`),
    );
    assert.deepEqual(offenders, [], "add it to settingsCatalog.ts and pass `setting`");
  });

  it("has a row for every entry", () => {
    const all = sources.map((s) => s.text).join("\n");
    assert.deepEqual(Object.keys(SETTINGS).filter((key) => !new RegExp(`SETTINGS\\.${key}\\b`).test(all)), []);
  });

  it("marks no two rows of a page the same", () => {
    const marks = Object.values(SETTINGS).map((s) => `${s.page}/${settingRowId(s.label)}`);
    assert.equal(new Set(marks).size, marks.length);
  });
});
