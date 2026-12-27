import { useEffect, useSyncExternalStore, type RefObject } from "react";
import { toast } from "sonner";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { WriteSession } from "../../../wailsjs/go/main/App";
import { requestDictationAccess, startDictation as startNative, stopDictation as stopNative } from "./api";

export type DictationState = {
  phase: "idle" | "starting" | "listening" | "finishing";
  text: string;
};

let state: DictationState = { phase: "idle", text: "" };
let level = 0;
const listeners = new Set<() => void>();
const inlineTargets = new Set<Element>();
let target: Element | null = null;
let discard = false;
let subscribed = false;
// Tells a start that was cancelled from the one after it.
let attempts = 0;
let finishTimer: number | null = null;

const isIdle = () => state.phase === "idle";

const clearFinishTimer = () => {
  if (finishTimer !== null) {
    window.clearTimeout(finishTimer);
    finishTimer = null;
  }
};

const armFinishFailsafe = () => {
  clearFinishTimer();
  finishTimer = window.setTimeout(() => {
    finishTimer = null;
    if (state.phase === "finishing") {
      finish(state.text);
    }
  }, 3000);
};

const set = (patch: Partial<DictationState>) => {
  state = { ...state, ...patch };
  if (state.phase !== "listening") level = 0;
  for (const listener of listeners) listener();
};

const isTextField = (element: Element | null): element is HTMLInputElement | HTMLTextAreaElement =>
  element instanceof HTMLTextAreaElement ||
  (element instanceof HTMLInputElement &&
    ["text", "search", "url", "email", ""].includes(element.type));

/** The session whose terminal an element belongs to (xterm's hidden text field, usually). */
const terminalSessionOf = (element: Element): string | null =>
  element.closest(".xterm")?.closest("[data-session-id]")?.getAttribute("data-session-id") || null;

/** Types the words where the cursor was. False when there is nowhere to put them. */
const deliver = async (text: string): Promise<boolean> => {
  const element = target;
  if (!element || !element.isConnected) return false;
  // First: xterm's text field is one too, but what goes in it isn't sent.
  const sessionId = terminalSessionOf(element);
  if (sessionId) {
    try {
      await WriteSession(sessionId, text);
      return true;
    } catch {
      return false;
    }
  }
  if (isTextField(element)) {
    element.focus();
    const start = element.selectionStart ?? element.value.length;
    const before = element.value.slice(0, start);
    const spaced = before && !/\s$/.test(before) ? ` ${text}` : text;
    // As a real edit, so undo takes it back.
    if (document.execCommand("insertText", false, spaced)) return true;
    element.setRangeText(spaced, start, element.selectionEnd ?? start, "end");
    element.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  }
  if (element instanceof HTMLElement && element.isContentEditable) {
    element.focus();
    const { anchorNode: node, anchorOffset: at } = window.getSelection() ?? { anchorNode: null, anchorOffset: 0 };
    // Between two nodes (after a chip) the offset counts nodes, not letters.
    const before =
      (node instanceof Text ? node.data.slice(0, at) : node?.childNodes[at - 1]?.textContent) ?? "";
    return document.execCommand("insertText", false, before && !/\s$/.test(before) ? ` ${text}` : text);
  }
  return false;
};

const finish = (text: string) => {
  clearFinishTimer();
  const heard = text.trim();
  const dropped = discard;
  discard = false;
  set({ phase: "idle", text: "" });
  const element = target;
  target = null;
  if (dropped || !heard) return;
  target = element;
  void deliver(heard).then((typed) => {
    target = null;
    if (typed) return;
    void navigator.clipboard.writeText(heard).then(
      () =>
        toast.success("Dictation copied", {
          description: "Nothing was focused to type into. Paste it where you want it.",
        }),
      () => toast.error("Nothing was focused to type into"),
    );
  });
};

const subscribeEvents = () => {
  if (subscribed) return;
  subscribed = true;
  EventsOn("dictation:event", (raw: unknown) => {
    const event = raw as { type?: string; text?: string; value?: number; message?: string };
    if (event.type === "level") {
      if (state.phase === "listening") level = typeof event.value === "number" ? event.value : 0;
      return;
    }
    if (event.type === "partial") {
      if (state.phase === "listening" || state.phase === "finishing") {
        set({ text: typeof event.text === "string" ? event.text : "" });
      }
      return;
    }
    if (event.type === "error") {
      clearFinishTimer();
      target = null;
      discard = false;
      set({ phase: "idle", text: "" });
      toast.error("Dictation stopped", { description: event.message });
      return;
    }
    if (event.type === "final" && state.phase !== "idle") {
      finish(typeof event.text === "string" ? event.text : "");
    }
  });
};

const refused = (message: string, denied?: "microphone" | "speech") => {
  if (!denied) {
    toast.error("Dictation couldn’t start", { description: message });
    return;
  }
  toast.error(
    denied === "microphone" ? "Dictation needs the microphone" : "Dictation needs Speech Recognition",
    {
      action: {
        label: "Allow",
        onClick: () =>
          void requestDictationAccess().catch(() => toast.error("Could not ask for access")),
      },
    },
  );
};

export const toggleDictation = async (into?: Element | null): Promise<void> => {
  subscribeEvents();
  if (state.phase === "listening") {
    set({ phase: "finishing" });
    armFinishFailsafe();
    void stopNative();
    return;
  }
  if (state.phase !== "idle") return;
  target = into ?? document.activeElement;
  discard = false;
  const attempt = ++attempts;
  set({ phase: "starting", text: "" });
  try {
    const started = await startNative();
    if (attempt !== attempts) {
      // Cancelled while it was getting ready; a newer start is left alone.
      if (started.ok && isIdle()) void stopNative();
      return;
    }
    if (!started.ok) {
      target = null;
      set({ phase: "idle" });
      refused(started.message || "Dictation couldn’t start.", started.denied);
      return;
    }
    if (target instanceof HTMLElement && target.isConnected) target.focus();
    set({ phase: "listening" });
  } catch (e) {
    if (attempt !== attempts) return;
    target = null;
    set({ phase: "idle" });
    refused(String((e as { message?: string })?.message || e || "Dictation couldn’t start."));
  }
};

export const cancelDictation = (): void => {
  if (state.phase === "idle") return;
  discard = true;
  if (state.phase === "starting") {
    attempts++;
    clearFinishTimer();
    target = null;
    set({ phase: "idle", text: "" });
    void stopNative();
    return;
  }
  if (state.phase === "listening") {
    set({ phase: "finishing" });
    armFinishFailsafe();
    void stopNative();
  }
};

const onChange = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useDictation = (): DictationState => useSyncExternalStore(onChange, () => state);

export const getDictationLevel = (): number => level;

export const useDictating = (): boolean =>
  useSyncExternalStore(onChange, () => state.phase !== "idle");

export const useDictatingInto = (ref: RefObject<Element | null>): boolean =>
  useSyncExternalStore(onChange, () => state.phase !== "idle" && target === ref.current);

/**
 * Registers a box (like the chat composer) to show live dictation inline in
 * place of its textarea, suppressing the floating pill while it is the target.
 */
export const useInlineDictation = (ref: RefObject<Element | null>): boolean => {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    inlineTargets.add(el);
    listeners.forEach((l) => l());
    return () => {
      inlineTargets.delete(el);
      listeners.forEach((l) => l());
    };
  }, [ref]);
  return useDictatingInto(ref);
};

export const useDictationInlineActive = (): boolean =>
  useSyncExternalStore(
    onChange,
    () => state.phase !== "idle" && target !== null && inlineTargets.has(target)
  );
