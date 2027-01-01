import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ExtensionEditorTheme } from "@/features/extensions/types";
import {
  editorColors,
  editorThemeName,
  monarchRules,
  normalizeColor,
  scopeColor,
  toShikiTheme,
} from "./vscodeTheme.ts";

const theme: ExtensionEditorTheme = {
  colors: { "editor.background": "#15121F", "editor.foreground": "#e0def4", "editorCursor.foreground": "#ABC" },
  tokenColors: [
    { settings: { foreground: "#e0def4" } },
    { scope: ["comment"], settings: { foreground: "#6e6a86", fontStyle: "italic" } },
    { scope: ["string"], settings: { foreground: "#f6c177" } },
    { scope: ["string.regexp"], settings: { foreground: "#eb6f92" } },
    { scope: ["meta.embedded string"], settings: { foreground: "#000000" } },
    { scope: ["keyword", "storage.type"], settings: { foreground: "#C4A7E7" } },
    { scope: ["constant.numeric"], settings: { fontStyle: "bold" } },
  ],
};

describe("normalizeColor", () => {
  it("turns hex colours into Monaco's form", () => {
    assert.equal(normalizeColor("#FFF"), "ffffff");
    assert.equal(normalizeColor("#ff7b7280"), "ff7b7280");
    assert.equal(normalizeColor("abcd"), "aabbccdd");
  });
  it("refuses anything else", () => {
    for (const bad of [undefined, null, "", "red", "#12", "oklch(0.5 0 0)"]) assert.equal(normalizeColor(bad), null);
  });
});

describe("scopeColor", () => {
  it("takes the most specific plain selector", () => {
    assert.equal(scopeColor(theme, "string"), "f6c177");
    assert.equal(scopeColor(theme, "string.regexp"), "eb6f92");
    assert.equal(scopeColor(theme, "string.quoted.double"), "f6c177");
    assert.equal(scopeColor(theme, "storage.type.function"), "c4a7e7");
  });
  it("skips descendant selectors and rules without a colour", () => {
    assert.equal(scopeColor(theme, "constant.numeric"), null);
    assert.equal(scopeColor(theme, "meta.embedded"), null);
  });
  it("does not match a selector that is only a prefix of a word", () => {
    assert.equal(scopeColor(theme, "keywords"), null);
  });
});

describe("monarchRules", () => {
  it("leads with the default text colour and maps Monaco's tokens", () => {
    const rules = monarchRules(theme);
    assert.deepEqual(rules[0], { token: "", foreground: "e0def4" });
    const byToken = Object.fromEntries(rules.map((r) => [r.token, r.foreground]));
    assert.equal(byToken.comment, "6e6a86");
    assert.equal(byToken.keyword, "c4a7e7");
    assert.equal(byToken.regexp, "eb6f92");
    assert.equal(byToken["attribute.value"], "f6c177");
    assert.equal(byToken.number, undefined);
  });
  it("uses the foreground it is given", () => {
    assert.deepEqual(monarchRules(theme, "#010203")[0], { token: "", foreground: "010203" });
  });
});

describe("editorColors", () => {
  it("lays the theme's colours over the base", () => {
    const out = editorColors({ "editor.background": "#000000", "editorWidget.border": "#111111" }, theme);
    assert.equal(out["editor.background"], "#15121f");
    assert.equal(out["editorCursor.foreground"], "#aabbcc");
    assert.equal(out["editorWidget.border"], "#111111");
  });
});

describe("editorThemeName", () => {
  it("is stable for the same colours and changes with them", () => {
    const copy = JSON.parse(JSON.stringify(theme)) as ExtensionEditorTheme;
    assert.equal(editorThemeName(theme), editorThemeName(copy));
    assert.match(editorThemeName(theme), /^qterm-ext-[0-9a-z]+$/);
    const changed = { ...theme, colors: { ...theme.colors, "editor.background": "#000000" } };
    assert.notEqual(editorThemeName(theme), editorThemeName(changed));
  });
});

describe("toShikiTheme", () => {
  it("carries the rules under the theme's name", () => {
    const shiki = toShikiTheme(theme, true);
    assert.equal(shiki.name, editorThemeName(theme));
    assert.equal(shiki.type, "dark");
    assert.equal(shiki.fg, "#e0def4");
    assert.equal(shiki.tokenColors, theme.tokenColors);
    assert.equal(toShikiTheme(theme, false).type, "light");
  });
});
