import { useEffect, useSyncExternalStore } from "react";
import { ListUpdateRisk } from "../../../wailsjs/go/main/App";
import { EventsOn } from "../../../wailsjs/runtime/runtime";

// Terminals running a command right now. The shell's own marks say when one
// starts and ends; a full look (which also covers shells without marks) is
// taken when something opens that shows it.

let busy: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();
let listening = false;

function put(next: ReadonlySet<string>) {
  if (next.size === busy.size && [...next].every((id) => busy.has(id))) return;
  busy = next;
  for (const l of listeners) l();
}

function mark(id: string, running: boolean) {
  if (!id || busy.has(id) === running) return;
  const next = new Set(busy);
  if (running) next.add(id);
  else next.delete(id);
  put(next);
}

function listen() {
  if (listening) return;
  listening = true;
  EventsOn("session:command", (p: { sessionId?: string; running?: boolean }) => mark(String(p?.sessionId || ""), Boolean(p?.running)));
  EventsOn("pty:exit", (p: { sessionId?: string }) => mark(String(p?.sessionId || ""), false));
}

async function refresh() {
  try {
    const risk = await ListUpdateRisk();
    put(new Set((risk?.busy ?? []).map((b) => String(b?.id || ""))));
  } catch {
    // What the events said still stands.
  }
}

function subscribe(listener: () => void) {
  listen();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useBusyTerminals(open: boolean): ReadonlySet<string> {
  useEffect(() => {
    if (open) void refresh();
  }, [open]);
  return useSyncExternalStore(subscribe, () => busy, () => busy);
}
