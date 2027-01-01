import assert from "node:assert/strict";
import { test } from "node:test";
import { besideFile, buildIconPack, fileIconUrl, folderIconUrl } from "./iconThemePack.ts";

const url = (file: string) => `at:${file}`;

test("icon paths stay in the extension's folder", () => {
  assert.equal(besideFile("dist/theme.json", "../icons/ts.svg"), "icons/ts.svg");
  assert.equal(besideFile("theme.json", "./icons/ts.svg"), "icons/ts.svg");
  assert.equal(besideFile("theme.json", "../up.svg"), null);
  assert.equal(besideFile("theme.json", "/etc/x.svg"), null);
});

const pack = buildIconPack(
  {
    iconDefinitions: {
      file: { iconPath: "i/file.svg" },
      ts: { iconPath: "i/ts.svg" },
      test: { iconPath: "i/test.svg" },
      env: { iconPath: "i/env.svg" },
      npm: { iconPath: "i/npm.svg" },
      dir: { iconPath: "i/dir.svg" },
      dirOpen: { iconPath: "i/dir-open.svg" },
      ci: { iconPath: "i/ci.svg" },
      lightTs: { iconPath: "i/light-ts.svg" },
    },
    file: "file",
    folder: "dir",
    folderExpanded: "dirOpen",
    fileNames: { "Package.json": "npm" },
    fileExtensions: { ts: "ts", "test.ts": "test", env: "env", md: "missing" },
    folderNames: { ".github/workflows": "ci" },
    light: { fileExtensions: { ts: "lightTs" } },
  },
  "theme.json",
  null,
  url,
);

test("a file takes its name's icon, then its longest suffix's, then the plain one", () => {
  assert.equal(fileIconUrl(pack, "a/package.json", "dark"), "at:i/npm.svg");
  assert.equal(fileIconUrl(pack, "a/x.test.ts", "dark"), "at:i/test.svg");
  assert.equal(fileIconUrl(pack, "a/x.y.ts", "dark"), "at:i/ts.svg");
  assert.equal(fileIconUrl(pack, ".env", "dark"), "at:i/env.svg");
  assert.equal(fileIconUrl(pack, "constructor", "dark"), "at:i/file.svg");
  // Named but not in the set: the plain one, not a hole.
  assert.equal(fileIconUrl(pack, "README.md", "dark"), "at:i/file.svg");
});

test("light and high contrast rules win where there are any", () => {
  assert.equal(fileIconUrl(pack, "x.ts", "light"), "at:i/light-ts.svg");
  assert.equal(fileIconUrl(pack, "x.ts", "highContrast"), "at:i/ts.svg");
});

test("folders go by name and by whether they are open", () => {
  assert.equal(folderIconUrl(pack, "repo/.github/workflows", false, "dark"), "at:i/ci.svg");
  assert.equal(folderIconUrl(pack, "src", false, "dark"), "at:i/dir.svg");
  assert.equal(folderIconUrl(pack, "src", true, "dark"), "at:i/dir-open.svg");
});

test("a set shipped as one file is drawn from it", () => {
  const one = buildIconPack({ file: "f" }, "t.json", { f: "<svg/>" }, url);
  assert.equal(fileIconUrl(one, "x", "dark"), "data:image/svg+xml;charset=utf-8,%3Csvg%2F%3E");
});
