import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  contributedFonts,
  declarationsCss,
  extensionAssetUrl,
  fontFaceCss,
  isSafeCssValue,
  terminalFontFor,
  themeDeclarations,
} from "./themeTokens.ts";
import type { ExtensionInfo } from "./types.ts";

const ext = (id: string, enabled: boolean, fonts?: ExtensionInfo["contributes"]["fonts"]) =>
  ({ id, enabled, rev: 3, contributes: { fonts } }) as unknown as ExtensionInfo;

describe("themeDeclarations", () => {
  it("maps colours, terminal entries, fonts and radius to custom properties", () => {
    const decls = themeDeclarations({
      colors: { background: "#101010", "chat-user": "oklch(0.24 0.05 300)", "--composer": "#222" },
      terminal: { cursor: "#e58be0" },
      fonts: { sans: "'Dusk Sans', system-ui", mono: "Menlo, monospace", terminal: "Menlo" },
      radius: "0.4rem",
    });
    assert.deepEqual(decls, [
      ["--background", "#101010"],
      ["--chat-user", "oklch(0.24 0.05 300)"],
      ["--composer", "#222"],
      ["--terminal-cursor", "#e58be0"],
      ["--font-sans", "'Dusk Sans', system-ui"],
      ["--font-mono", "Menlo, monospace"],
      ["--radius", "0.4rem"],
    ]);
  });

  it("drops names and values that could leave the rule", () => {
    const decls = themeDeclarations({
      colors: { background: "red; } body { display: none", "bad name": "#fff", ok: "#fff" },
      radius: "4px}",
      fonts: { sans: "</style><script>" },
    });
    assert.deepEqual(decls, [["--ok", "#fff"]]);
  });

  it("sets nothing for a theme with nothing in it", () => {
    assert.deepEqual(themeDeclarations({ colors: {} }), []);
    assert.equal(declarationsCss(":root", []), "");
  });

  it("writes one rule", () => {
    assert.equal(
      declarationsCss(":root", [
        ["--a", "1"],
        ["--b", "2"],
      ]),
      ":root { --a: 1; --b: 2; }"
    );
  });
});

describe("isSafeCssValue", () => {
  it("accepts colours and font stacks", () => {
    assert.ok(isSafeCssValue("oklch(0.5 0.1 200 / 50%)"));
    assert.ok(isSafeCssValue(`"Dusk Sans", system-ui`));
  });
  it("refuses what closes a rule or a tag", () => {
    for (const bad of ["", " ", "a;b", "a{", "a}", "<", "a\\b", 3]) assert.equal(isSafeCssValue(bad), false);
  });
});

describe("fontFaceCss", () => {
  const url = (file: string) => `http://127.0.0.1:1/ext/dusk/${file}`;
  it("writes a rule per face with its format", () => {
    const css = fontFaceCss(
      [
        { family: "Dusk Sans", file: "fonts/dusk.woff2", weight: "100 900" },
        { family: "Dusk Mono", file: "mono.ttf", style: "italic" },
      ],
      url
    );
    assert.match(css, /font-family: "Dusk Sans"; src: url\("http:\/\/127\.0\.0\.1:1\/ext\/dusk\/fonts\/dusk\.woff2"\) format\("woff2"\)/);
    assert.match(css, /font-weight: 100 900/);
    assert.match(css, /format\("truetype"\).*font-style: italic/);
  });
  it("skips faces it can't write safely", () => {
    const css = fontFaceCss(
      [
        { family: `X"; } body {`, file: "x.woff2" },
        { family: "X", file: "x.svg" },
        { family: "X", file: "x.woff2", weight: "900; color: red" },
      ],
      url
    );
    assert.equal(css.split("@font-face").length - 1, 1);
    assert.doesNotMatch(css, /color: red/);
  });
});

describe("contributedFonts", () => {
  it("merges enabled extensions, later ones winning", () => {
    const out = contributedFonts([
      ext("a", true, { sans: "A Sans", terminal: "A Mono", faces: [{ family: "A Sans", file: "a.woff2" }] }),
      ext("off", false, { sans: "Off Sans" }),
      ext("b", true, { sans: "B Sans" }),
      ext("c", true),
    ]);
    assert.deepEqual(out.fonts, { sans: "B Sans", terminal: "A Mono" });
    assert.deepEqual(out.faces, [{ extensionId: "a", rev: 3, face: { family: "A Sans", file: "a.woff2" } }]);
  });
});

describe("terminalFontFor", () => {
  it("prefers the theme, then a contribution, then the default", () => {
    assert.equal(terminalFontFor({ terminal: "Theme Mono" }, { terminal: "Ext Mono" }, "Default"), "Theme Mono");
    assert.equal(terminalFontFor({ sans: "X" }, { terminal: "Ext Mono" }, "Default"), "Ext Mono");
    assert.equal(terminalFontFor(null, {}, "Default"), "Default");
    assert.equal(terminalFontFor({ terminal: "bad;" }, {}, "Default"), "Default");
  });
});

describe("extensionAssetUrl", () => {
  it("encodes each part and adds the token", () => {
    assert.equal(
      extensionAssetUrl("http://127.0.0.1:9", "t k", "dusk", "/fonts/my font.woff2"),
      "http://127.0.0.1:9/t/t%20k/ext/dusk/fonts/my%20font.woff2"
    );
    assert.equal(extensionAssetUrl("http://h", "", "dusk", "a.css"), "http://h/ext/dusk/a.css");
    assert.equal(extensionAssetUrl("", "t", "dusk", "a.css"), "");
    assert.equal(extensionAssetUrl("http://h", "", "dusk", "a.css", 4), "http://h/ext/dusk/a.css?v=4");
  });

  it("keeps the token when a stylesheet's relative url() resolves against it", () => {
    const sheet = extensionAssetUrl("http://127.0.0.1:9", "abc", "dusk", "theme/dusk.css");
    assert.equal(new URL("../fonts/a.woff2", sheet).href, "http://127.0.0.1:9/t/abc/ext/dusk/fonts/a.woff2");
    assert.equal(new URL("img/bg.png?x=1", sheet).href, "http://127.0.0.1:9/t/abc/ext/dusk/theme/img/bg.png?x=1");
  });
});
