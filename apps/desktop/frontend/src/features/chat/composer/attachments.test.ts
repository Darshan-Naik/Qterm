import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_ATTACHMENTS,
  appendText,
  attachableType,
  mentionPath,
  sortFiles,
} from "./attachments.ts";

const MB = 1024 * 1024;

describe("attachments", () => {
  it("knows images and PDFs by type or extension", () => {
    assert.equal(attachableType("shot.PNG"), "image/png");
    assert.equal(attachableType("x", "image/webp"), "image/webp");
    assert.equal(attachableType("spec.pdf"), "application/pdf");
    assert.equal(attachableType("notes.txt", "text/plain"), "");
  });

  it("splits files into attachments, paths and refusals", () => {
    const out = sortFiles(
      [
        { name: "a.png", type: "image/png", size: MB },
        { name: "big.png", type: "image/png", size: 6 * MB },
        { name: "doc.pdf", type: "application/pdf", size: 15 * MB },
        { name: "main.go", type: "", size: 100 },
      ],
      MAX_ATTACHMENTS
    );
    assert.deepEqual(out.attach.map((a) => a.file.name), ["a.png", "doc.pdf"]);
    assert.deepEqual(out.paths.map((p) => p.name), ["main.go"]);
    assert.equal(out.errors.length, 1);
    assert.match(out.errors[0], /big\.png is too large/);
  });

  it("stops at the room left and says so once", () => {
    const files = Array.from({ length: 4 }, (_, i) => ({ name: `${i}.png`, type: "image/png", size: 1 }));
    const out = sortFiles(files, 2);
    assert.equal(out.attach.length, 2);
    assert.deepEqual(out.errors, [`Up to ${MAX_ATTACHMENTS} attachments per message`]);
  });

  it("mentions files relative to the project, quoting spaces", () => {
    assert.equal(mentionPath("/p/app/src/a.go", "/p/app"), "@src/a.go");
    assert.equal(mentionPath("/tmp/my file.txt", "/p/app"), '@"/tmp/my file.txt"');
  });

  it("appends to the draft with one space between", () => {
    assert.equal(appendText("", "@a.go"), "@a.go ");
    assert.equal(appendText("see", "@a.go"), "see @a.go ");
    assert.equal(appendText("see ", "@a.go"), "see @a.go ");
  });
});
