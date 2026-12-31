import { createContext, useContext, useEffect, useRef } from "react";

/** What the message box's keys reach on a card. */
export type AnswerableCard = { focusAllow: () => void; deny: () => void };

export type ApprovalKeys = {
  /** Puts a card over the message box; `card` is null for one the keys can't answer. */
  add: (card: AnswerableCard | null) => () => void;
  /** The keys would act right now, so the card shows them. */
  armed: boolean;
  /** Back to the message box. */
  focusBox: () => void;
};

/** Set by a chat around the requests over its message box. */
export const ApprovalKeysContext = createContext<ApprovalKeys | null>(null);

/** Registers this card with the chat it is in. Outside one there are no keys. */
export function useApprovalCard(card: AnswerableCard | null): ApprovalKeys | null {
  const keys = useContext(ApprovalKeysContext);
  const latest = useRef(card);
  latest.current = card;
  const add = keys?.add;
  const answerable = card !== null;
  useEffect(
    () =>
      add?.(
        answerable
          ? { focusAllow: () => latest.current?.focusAllow(), deny: () => latest.current?.deny() }
          : null
      ),
    [add, answerable]
  );
  return keys;
}
