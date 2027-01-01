import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createFrameReader, encodeFrame, MAGIC, type Frame } from "./frames.ts";
import { answerHere, callNumber, isForTheWindow } from "./ownWindow.ts";

const src = join(dirname(fileURLToPath(import.meta.url)), "..");

test("only the window's own link knows of Wails", () => {
  const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f) && !f.includes(".test."));
  const named = files.filter((f) => /from "@wails(io)?\/runtime"|window\._?wails/.test(readFileSync(join(src, f), "utf8")));
  assert.deepEqual(named.filter((f) => f !== "engine/wailsLink.ts"), [], "call through the bindings, or engine/link.ts");
});

test("messages come out whole, however the socket cut them", () => {
  const sent: Frame[] = [
    { k: "hello", h: { protocol: 1, app: true } },
    { k: "event", ev: "pty:data", d: { data: "é漢" } },
    { k: "return", id: 7, r: [1, 2] },
  ];
  const mark = new TextEncoder().encode(MAGIC);
  const all = new Uint8Array([...mark, ...sent.flatMap((f) => [...encodeFrame(f)])]);
  for (const size of [1, 3, 64, all.length]) {
    const got: Frame[] = [];
    const read = createFrameReader((f) => got.push(f));
    for (let at = 0; at < all.length; at += size) read(all.subarray(at, at + size));
    assert.deepEqual(got, sent, `in pieces of ${size}`);
  }
  assert.throws(() => createFrameReader(() => undefined)(new TextEncoder().encode("<!doctype html><html>")));
});

test("a call's number is the one in the bindings", () => {
  const bindings = readFileSync(join(src, "../bindings/qterm/app.ts"), "utf8");
  for (const name of ["SaveLayout", "SetFocusedSession", "ListSessions"]) {
    const at = bindings.slice(bindings.indexOf(`export function ${name}(`));
    assert.equal(callNumber(name), Number(/ByID\((\d+)/.exec(at)?.[1]), name);
  }
});

test("a page beside the app's window keeps its layout to itself", () => {
  const kept = new Map<string, string>();
  const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) } as unknown as Storage;
  answerHere(callNumber("SaveLayout"), ["p1", { type: "leaf" }], store);
  assert.deepEqual(answerHere("main.App.GetLayout", ["p1"], store), { result: { type: "leaf" } });
  assert.deepEqual(answerHere("main.App.GetLayout", ["p2"], store), { result: null });
  assert.equal(answerHere("main.App.ListSessions", [], store), null);
});

test("the window's menus don't work the page, and everything else reaches it", () => {
  for (const event of ["app:menu-command", "app:zoom", "app:question", "window:fullscreen", "panel:closed", "workspace:open-tab"]) {
    assert.ok(isForTheWindow(event), event);
  }
  for (const event of ["chat:event", "pty:data", "sessions:changed", "app:theme", "unsaved:apply", "machine:back"]) {
    assert.ok(!isForTheWindow(event), event);
  }
});
