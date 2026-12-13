import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { KeepAwakeStatus, SetKeepAwakeLid, SetKeepAwakeMode } from "../../../wailsjs/go/main/App";

export type KeepAwakeMode = "off" | "agents" | "always";

export type KeepAwakeState = {
  mode: KeepAwakeMode;
  active: boolean;
  lid: boolean;
  lidAvailable: boolean;
  lidSupported: boolean;
};

export const KEEP_AWAKE_OPTIONS: { value: KeepAwakeMode; label: string; description: string }[] = [
  { value: "off", label: "Off", description: "Sleep as usual" },
  { value: "agents", label: "While agents work", description: "Only while an agent is working" },
  { value: "always", label: "Always", description: "While Qterm is open" },
];

let state: KeepAwakeState = {
  mode: "off",
  active: false,
  lid: false,
  lidAvailable: false,
  lidSupported: false,
};
let bound = false;
const listeners = new Set<() => void>();

function asState(raw: unknown): KeepAwakeState | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const mode = o.mode === "agents" || o.mode === "always" ? o.mode : "off";
  return {
    mode,
    active: Boolean(o.active),
    lid: Boolean(o.lid),
    lidAvailable: Boolean(o.lidAvailable),
    lidSupported: Boolean(o.lidSupported),
  };
}

function apply(raw: unknown) {
  const next = asState(raw);
  if (!next) return;
  state = next;
  for (const l of listeners) l();
}

/** Re-read from main (the lid rule may have been installed from Permissions). */
export function refreshKeepAwake() {
  void KeepAwakeStatus().then(apply).catch(() => undefined);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!bound) {
    bound = true;
    EventsOn("keepawake:changed", apply);
    refreshKeepAwake();
  }
  return () => {
    listeners.delete(listener);
  };
}

function snapshot() {
  return state;
}

export function useKeepAwake(): KeepAwakeState {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

function fail(e: unknown) {
  toast.error(String((e as { message?: string })?.message || e || "Keep awake failed"));
}

export async function setKeepAwakeMode(mode: KeepAwakeMode) {
  try {
    apply(await SetKeepAwakeMode(mode));
  } catch (e) {
    fail(e);
    refreshKeepAwake();
  }
}

export async function setKeepAwakeLid(on: boolean) {
  try {
    apply(await SetKeepAwakeLid(on));
  } catch (e) {
    fail(e);
  }
}

/** Short state for the button's tooltip and menu header. */
export function keepAwakeStateLabel({ mode, active }: KeepAwakeState): string {
  if (mode === "always") return "On";
  if (mode === "off") return "Off";
  return active ? "Agents working" : "Waiting for agents";
}
