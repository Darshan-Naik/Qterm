import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { languageOf, mediaKindOf, previewKindOf } from "./fileKinds.ts";

describe("fileKinds", () => {
  it("identifies svg, markdown, and table preview kinds", () => {
    assert.equal(previewKindOf("icons/logo.svg"), "svg");
    assert.equal(previewKindOf("LOGO.SVG"), "svg");
    assert.equal(previewKindOf("README.md"), "markdown");
    assert.equal(previewKindOf("data/report.csv"), "table");
    assert.equal(previewKindOf("src/index.ts"), null);
  });

  it("maps svg and xml to xml language and keeps raster images as media", () => {
    assert.equal(languageOf("icons/logo.svg"), "xml");
    assert.equal(languageOf("config.xml"), "xml");
    assert.equal(mediaKindOf("icons/logo.svg"), null);
    assert.equal(mediaKindOf("photo.png"), "image");
  });

  it("knows a language by extension or by the file's name", () => {
    const cases = {
      "a.mts": "typescript",
      "a.kt": "kotlin",
      "a.toml": "ini",
      "a.scss": "scss",
      Dockerfile: "dockerfile",
      "app/Dockerfile.dev": "dockerfile",
      Makefile: "shell",
      ".env.local": "ini",
      ".gitignore": "ini",
      LICENSE: "plaintext",
      "a.b/notes": "plaintext",
    };
    for (const [path, want] of Object.entries(cases)) assert.equal(languageOf(path), want, path);
  });
});
