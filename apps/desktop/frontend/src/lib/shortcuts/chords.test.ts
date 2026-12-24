import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { chordFromEvent, chordsOverlap, eventMatchesChord } from "./chords.ts";
import type { KeyChord } from "./types.ts";

type Press = Partial<Pick<KeyboardEvent, "metaKey" | "ctrlKey" | "altKey" | "shiftKey">>;
const press = (key: string, code: string, mods: Press = {}) =>
  ({ key, code, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...mods }) as KeyboardEvent;

const modW: KeyChord = { key: "w", metaOrCtrl: true };

describe("eventMatchesChord", () => {
  it("leaves Ctrl to the terminal on a Mac", () => {
    assert.equal(eventMatchesChord(press("w", "KeyW", { metaKey: true }), modW, true), true);
    assert.equal(eventMatchesChord(press("w", "KeyW", { ctrlKey: true }), modW, true), false);
    assert.equal(eventMatchesChord(press("w", "KeyW", { ctrlKey: true }), modW, false), true);
  });

  it("keeps Ctrl chords and Alt chords apart from the app's modifier", () => {
    const ctrlTab: KeyChord = { key: "Tab", codes: ["Tab"], ctrlOnly: true };
    assert.equal(eventMatchesChord(press("Tab", "Tab", { ctrlKey: true }), ctrlTab, true), true);
    assert.equal(eventMatchesChord(press("Tab", "Tab", { metaKey: true }), ctrlTab, true), false);
    const altLeft: KeyChord = { key: "ArrowLeft", alt: true };
    assert.equal(eventMatchesChord(press("ArrowLeft", "ArrowLeft", { altKey: true }), altLeft, true), true);
    assert.equal(
      eventMatchesChord(press("ArrowLeft", "ArrowLeft", { altKey: true, metaKey: true }), altLeft, true),
      false
    );
  });
});

describe("chordFromEvent", () => {
  it("names keys Option and Shift change by where they are", () => {
    assert.deepEqual(chordFromEvent(press("Ω", "KeyZ", { metaKey: true, altKey: true }), { mac: true }), {
      key: "z",
      codes: ["KeyZ"],
      metaOrCtrl: true,
      alt: true,
    });
    assert.deepEqual(chordFromEvent(press(":", "Semicolon", { metaKey: true, shiftKey: true }), { mac: true }), {
      key: ";",
      codes: ["Semicolon"],
      metaOrCtrl: true,
      shift: true,
    });
  });

  it("records Ctrl as Ctrl on a Mac", () => {
    assert.deepEqual(chordFromEvent(press("j", "KeyJ", { ctrlKey: true }), { mac: true }), { key: "j", ctrlOnly: true });
    assert.deepEqual(chordFromEvent(press("j", "KeyJ", { ctrlKey: true }), { mac: false }), { key: "j", metaOrCtrl: true });
  });

  it("refuses what would take typing away", () => {
    assert.equal(chordFromEvent(press("k", "KeyK"), { mac: true }), null);
    assert.equal(chordFromEvent(press("å", "KeyA", { altKey: true }), { mac: true }), null);
    assert.equal(chordFromEvent(press("Meta", "MetaLeft", { metaKey: true }), { mac: true }), null);
    assert.deepEqual(chordFromEvent(press("å", "KeyA", { altKey: true }), { mac: true, anywhere: true }), {
      key: "a",
      codes: ["KeyA"],
      alt: true,
    });
    assert.deepEqual(chordFromEvent(press("ArrowLeft", "ArrowLeft", { altKey: true }), { mac: true }), {
      key: "ArrowLeft",
      codes: ["ArrowLeft"],
      alt: true,
    });
  });

  it("matches the press it was made from", () => {
    for (const e of [
      press("Ω", "KeyZ", { metaKey: true, altKey: true }),
      press("!", "Digit1", { metaKey: true, shiftKey: true }),
      press("`", "Backquote", { ctrlKey: true, shiftKey: true }),
    ]) {
      assert.equal(eventMatchesChord(e, chordFromEvent(e, { mac: true })!, true), true);
    }
  });
});

describe("chordsOverlap", () => {
  it("sees one key however it was written down", () => {
    const byCode: KeyChord = { key: "z", codes: ["KeyZ"], metaOrCtrl: true, alt: true };
    assert.equal(chordsOverlap(byCode, { key: "z", metaOrCtrl: true, alt: true }), true);
    assert.equal(chordsOverlap(byCode, { key: "Ω", codes: ["KeyZ"], metaOrCtrl: true, alt: true }), true);
    assert.equal(chordsOverlap(byCode, { key: "z", metaOrCtrl: true }), false);
    assert.equal(chordsOverlap(modW, { key: "w", ctrlOnly: true }), false);
  });
});
