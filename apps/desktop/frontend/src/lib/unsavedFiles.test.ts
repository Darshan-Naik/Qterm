import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { settleUnsaved, unsavedQuestion, type UnsavedAction, type UnsavedAnswer, type UnsavedFile } from "./unsavedFiles.ts";

const file = (path: string): UnsavedFile => ({ key: `/p/${path}`, path });

function setup(answer: UnsavedAnswer, opts: { autoSave?: boolean; fails?: string[] } = {}) {
  const asked: UnsavedFile[][] = [];
  const applied: [string[], UnsavedAction][] = [];
  return {
    asked,
    applied,
    ask: async (files: UnsavedFile[]) => {
      asked.push(files);
      return answer;
    },
    apply: async (keys: string[], action: UnsavedAction) => {
      applied.push([keys, action]);
      if (action === "discard") return [];
      return keys.filter((key) => (action === "auto" && !opts.autoSave) || opts.fails?.includes(key));
    },
  };
}

describe("settleUnsaved", () => {
  const files = [file("a.ts"), file("b.ts")];

  it("goes ahead without a word when there is nothing unsaved", async () => {
    const steps = setup("cancel");
    assert.equal(await settleUnsaved({ files: [], ...steps }), true);
    assert.deepEqual([steps.asked, steps.applied], [[], []]);
  });

  it("saves without asking when auto save is on", async () => {
    const steps = setup("cancel", { autoSave: true });
    assert.equal(await settleUnsaved({ files, ...steps }), true);
    assert.deepEqual(steps.asked, []);
  });

  it("asks only about what auto save could not write", async () => {
    const steps = setup("discard", { autoSave: true, fails: ["/p/b.ts"] });
    assert.equal(await settleUnsaved({ files, ...steps }), true);
    assert.deepEqual(steps.asked, [[files[1]]]);
    assert.deepEqual(steps.applied.at(-1), [["/p/b.ts"], "discard"]);
  });

  it("asks once for all of them when it is off, and saves", async () => {
    const steps = setup("save");
    assert.equal(await settleUnsaved({ files, ...steps }), true);
    assert.deepEqual(steps.asked, [files]);
    assert.deepEqual(steps.applied.at(-1), [["/p/a.ts", "/p/b.ts"], "save"]);
  });

  it("stays when the user cancels, or a save fails", async () => {
    const cancelled = setup("cancel");
    assert.equal(await settleUnsaved({ files, ...cancelled }), false);
    assert.deepEqual(cancelled.applied.map(([, action]) => action), ["auto"]);
    assert.equal(await settleUnsaved({ files, ...setup("save", { fails: ["/p/a.ts"] }) }), false);
  });
});

it("names the one file, or lists them, cut short", () => {
  assert.equal(unsavedQuestion([file("src/a.ts")]).title, "Save changes to “a.ts”?");
  assert.deepEqual(unsavedQuestion([file("src/a.ts"), file("src/b.ts")]), {
    title: "Save changes to 2 files?",
    detail: "src/a.ts\nsrc/b.ts",
  });
  const { detail } = unsavedQuestion(Array.from({ length: 10 }, (_, i) => file(`${i}.ts`)));
  assert.equal(detail.split("\n").length, 9);
  assert.match(detail, /and 2 more$/);
});
