import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { answerKey, keysArmed, type AnswerKeyState } from "./approvalKeys";
import type { AnswerableCard, ApprovalKeys } from "./approvalKeysContext";
import { isOverlayOpen, isWindowFocused } from "./windowState";

type UseApprovalKeysInput = {
  /** Holds the message box and nothing else that takes text. */
  boxRef: RefObject<HTMLElement | null>;
  /** The box holds nothing, and nothing is on its way into it. */
  boxEmpty: boolean;
  focusBox: () => void;
};

/**
 * ⌘↵ and ⌘⌫ from a chat's message box, for the one request it is stopped on
 * (see approvalKeys.ts). Cards register through ApprovalKeysContext; a session
 * shown beside the chat has a box and requests of its own.
 */
export function useApprovalKeys({ boxRef, boxEmpty, focusBox }: UseApprovalKeysInput): {
  keys: ApprovalKeys;
  onKeyDownCapture: (e: KeyboardEvent<HTMLElement>) => void;
} {
  const cards = useRef(new Set<{ card: AnswerableCard | null }>());
  const [waiting, setWaiting] = useState(0);
  const [answerable, setAnswerable] = useState(false);
  const add = useCallback((card: AnswerableCard | null) => {
    const entry = { card };
    const count = () => {
      setWaiting(cards.current.size);
      setAnswerable([...cards.current].some((c) => c.card));
    };
    cards.current.add(entry);
    count();
    return () => {
      cards.current.delete(entry);
      count();
    };
  }, []);

  const inBox = useCallback(
    (el: Element | null) => !!el && !!boxRef.current?.contains(el) && !!el.closest("[data-prompt-input]"),
    [boxRef]
  );
  const read = useCallback(
    () => ({ windowFocused: isWindowFocused(), inBox: inBox(document.activeElement), overlayOpen: isOverlayOpen() }),
    [inBox]
  );

  // Where the focus is and what is open, watched only while the keys could act.
  const possible = waiting === 1 && answerable;
  const [around, setAround] = useState({ windowFocused: false, inBox: false, overlayOpen: false });
  useEffect(() => {
    if (!possible) return;
    let frame = 0;
    const look = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() =>
        setAround((was) => {
          const now = read();
          return was.windowFocused === now.windowFocused && was.inBox === now.inBox && was.overlayOpen === now.overlayOpen
            ? was
            : now;
        })
      );
    };
    look();
    const events = ["focusin", "focusout", "visibilitychange"] as const;
    window.addEventListener("focus", look);
    window.addEventListener("blur", look);
    for (const name of events) document.addEventListener(name, look);
    // Menus and dialogs are put at the end of the page.
    const added = new MutationObserver(look);
    added.observe(document.body, { childList: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("focus", look);
      window.removeEventListener("blur", look);
      for (const name of events) document.removeEventListener(name, look);
      added.disconnect();
    };
  }, [possible, read]);

  const state: AnswerKeyState = { ...around, boxEmpty, waiting, answerable };
  const armed = keysArmed(state);
  const focusRef = useRef(focusBox);
  focusRef.current = focusBox;
  const keys = useMemo<ApprovalKeys>(() => ({ add, armed, focusBox: () => focusRef.current() }), [add, armed]);

  const onKeyDownCapture = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== "Enter" && e.key !== "Backspace") return;
    const action = answerKey({ ...state, ...read(), waiting: cards.current.size }, e.nativeEvent);
    const card = action ? [...cards.current][0]?.card : null;
    if (!card) return;
    e.preventDefault();
    e.stopPropagation();
    if (action === "focus-allow") card.focusAllow();
    else card.deny();
  };

  return { keys, onKeyDownCapture };
}
