import { useSyncExternalStore } from "react";
import { CurrentDoodle, EndDoodlePreview, ReportDoodleMenu } from "../../../wailsjs/go/main/App";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import type { DoodleMenu } from "../../../bindings/qterm/models";
import type { Doodle } from "../../../bindings/qterm/internal/doodles/models";
import { readDeviceList, writeDeviceJSON } from "@/lib/deviceStore";
import { settleDoodle, toggleHiddenDoodle, type DoodleMenuState } from "./doodleState";

export type { Doodle };

const HIDDEN_KEY = "qterm.hiddenDoodles";

let doodle: Doodle | null = null;
let visible: Doodle | null = null;
let menu: DoodleMenuState = "none";
let started = false;
const listeners = new Set<() => void>();

function settle() {
  const next = settleDoodle(doodle, readDeviceList(HIDDEN_KEY));
  if (next.visible === visible && next.menu === menu) return;
  visible = next.visible;
  menu = next.menu;
  for (const listener of listeners) listener();
}

function take(next: Doodle | null | undefined) {
  doodle = next ?? null;
  settle();
}

function start() {
  if (started) return;
  started = true;
  (EventsOn as (event: string, handler: (next: Doodle | null) => void) => unknown)("doodle:changed", take);
  void CurrentDoodle()
    .then(take)
    .catch(() => undefined);
  // Hidden or shown in another window.
  window.addEventListener("storage", (event) => {
    if (event.key === HIDDEN_KEY) settle();
  });
}

function subscribe(listener: () => void): () => void {
  start();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getVisible = () => visible;

/** The doodle to show now, or null: none is out, or the user hid this one. */
export function useDoodle(): Doodle | null {
  return useSyncExternalStore(subscribe, getVisible, getVisible);
}

/** Keeps the View menu on what there is to hide or show. The main window's to do. */
export function followDoodleMenu(): () => void {
  let reported: DoodleMenuState | null = null;
  const report = () => {
    if (menu === reported) return;
    reported = menu;
    void ReportDoodleMenu(menu as DoodleMenu).catch(() => undefined);
  };
  report();
  return subscribe(report);
}

/** Hides the one that is out until there is another, or brings it back. A preview ends instead. */
export function toggleDoodle() {
  if (!doodle) return;
  if (doodle.preview) {
    void EndDoodlePreview();
    return;
  }
  writeDeviceJSON(HIDDEN_KEY, toggleHiddenDoodle(readDeviceList(HIDDEN_KEY), doodle.id));
  settle();
}

/**
 * Which have played their opening since the app started: it is a surprise
 * once, and a distraction every time a tab is switched.
 */
const played = new Set<string>();

export function takeIntro(rev: string): boolean {
  if (played.has(rev)) return false;
  played.add(rev);
  return true;
}
