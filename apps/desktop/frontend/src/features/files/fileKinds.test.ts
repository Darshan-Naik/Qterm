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
});
