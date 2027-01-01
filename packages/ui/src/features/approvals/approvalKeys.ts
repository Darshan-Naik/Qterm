// Answering the request a chat is stopped on from its message box: ⌘↵ goes to
// the card's Allow button (never allowing by itself) and ⌘⌫ denies. In any
// other state the keys keep what they do in the box.

/** How long a request has to be on screen before a press or click may allow it. */
export const ANSWER_GUARD_MS = 400;

export type AnswerKeyState = {
  /** The window is focused and visible. */
  windowFocused: boolean;
  /** The caret is in the message box of the chat the request is in. */
  inBox: boolean;
  /** That box holds nothing (no text, file or queued message) and nothing is being dictated into it. */
  boxEmpty: boolean;
  /** Requests waiting over the box. One is the only number the keys act on. */
  waiting: number;
  /** That one is a yes or a no, or a plan. */
  answerable: boolean;
  /** A menu, popover or dialog is open. */
  overlayOpen: boolean;
};

export type KeyPress = Pick<
  KeyboardEvent,
  "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey" | "repeat" | "isComposing"
>;

export const keysArmed = (s: AnswerKeyState): boolean =>
  s.windowFocused && s.inBox && s.boxEmpty && s.waiting === 1 && s.answerable && !s.overlayOpen;

const plain = (press: KeyPress) =>
  !press.repeat && !press.isComposing && !press.metaKey && !press.ctrlKey && !press.altKey && !press.shiftKey;

export function answerKey(state: AnswerKeyState, press: KeyPress): "focus-allow" | "deny" | null {
  if (press.repeat || press.isComposing || press.altKey || press.shiftKey) return null;
  if (!press.metaKey || press.ctrlKey) return null;
  const action = press.key === "Enter" ? "focus-allow" : press.key === "Backspace" ? "deny" : null;
  return action && keysArmed(state) ? action : null;
}

/** Whether Return or Space on a focused Allow button may allow: a fresh press, once the request could be read. */
export const mayAllowByKey = (
  state: { windowFocused: boolean; overlayOpen: boolean; ageMs: number },
  press: KeyPress
): boolean =>
  state.windowFocused &&
  !state.overlayOpen &&
  state.ageMs >= ANSWER_GUARD_MS &&
  plain(press) &&
  (press.key === "Enter" || press.key === " ");

/** Whether Escape on a card goes back to the message box. */
export const escapesToBox = (overlayOpen: boolean, press: KeyPress): boolean =>
  !overlayOpen && plain(press) && press.key === "Escape";
