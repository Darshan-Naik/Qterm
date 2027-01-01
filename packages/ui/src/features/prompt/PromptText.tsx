import { useMemo, type ReactNode } from "react";
import { parseReviewNotes } from "@/features/review/noteText";
import type { PromptNames } from "./invocations";
import { PlainText } from "./PlainText";
import { TokenChip } from "./TokenChip";
import { NO_NAMES, parseTokens } from "./tokens";

type PromptTextProps = {
  text: string;
  /** What the agent can be told to call by name, so a chip can say what it does. */
  names?: PromptNames;
  /** The session's folder, for plain paths in the text to open the files they name. */
  cwd?: string;
  onOpenFile?: (path: string) => void;
};

/**
 * What the user wrote, as they saw it when they wrote it: whatever it tags is a
 * chip in place. Comments on a diff that went with it and aren't referred to in
 * the text follow it.
 */
export function PromptText({ text, names = NO_NAMES, cwd, onOpenFile }: PromptTextProps) {
  const { parts, rest } = useMemo(() => {
    const { message, notes } = parseReviewNotes(text);
    const options = { names, notes, sent: true };
    const tokens = parseTokens(message, options);
    const parts: ReactNode[] = [];
    const plain = (start: number, end: number) => {
      if (end <= start) return;
      const words = message.slice(start, end);
      parts.push(
        cwd && onOpenFile ? <PlainText key={`plain-${start}`} text={words} cwd={cwd} onOpenFile={onOpenFile} /> : words
      );
    };
    let from = 0;
    for (const token of tokens) {
      plain(from, token.start);
      parts.push(<TokenChip key={token.start} token={token} onOpenFile={onOpenFile} />);
      from = token.end;
    }
    plain(from, message.length);
    const mentioned = new Set(tokens.map((token) => token.note));
    // The numbers in the text are the comments' own; the chip for one not
    // referred to is made the same way.
    const rest = notes.flatMap((note, i) => (mentioned.has(note) ? [] : parseTokens(`[comment ${i + 1}]`, options)));
    return { parts, rest };
  }, [text, names, cwd, onOpenFile]);

  return (
    <>
      {parts}
      {rest.length > 0 ? (
        <span className="mt-1 flex flex-wrap gap-x-2 gap-y-1 first:mt-0">
          {rest.map((token) => (
            <TokenChip key={token.raw} token={token} onOpenFile={onOpenFile} />
          ))}
        </span>
      ) : null}
    </>
  );
}
