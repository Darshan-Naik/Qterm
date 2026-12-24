import { useCallback, useState } from "react";
import { mentionToken, slashToken } from "./promptMatch";

export type PromptTyping = {
  caret: number;
  setCaret: (caret: number) => void;
  /** Call from the box's onChange and onSelect, so the menu follows the caret. */
  track: (input: HTMLTextAreaElement) => void;
  /** The command name being typed at the caret, after its "/". */
  command: string | undefined;
  /** The file or server being named at the caret, after its "@". */
  mention: string | undefined;
};

/** What is being named at the caret of a prompt box, which says what its menu has to load. */
export function usePromptTyping(value: string, enabled = true): PromptTyping {
  const [caret, setCaret] = useState(0);
  const track = useCallback((input: HTMLTextAreaElement) => setCaret(input.selectionStart), []);
  const command = enabled ? slashToken(value, caret) : undefined;
  const mention = enabled && command === undefined ? mentionToken(value, caret) : undefined;
  return { caret, setCaret, track, command, mention };
}
