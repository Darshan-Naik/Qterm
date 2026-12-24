import { useEffect, useRef, useState } from "react";
import { NotchReplyBox } from "./NotchReplyBox";
import { notchApi } from "./notchApi";
import { draftFor, keepDraft, letDraftGo } from "./replyDrafts";
import type { NotchAlert } from "./types";

type NotchReplyProps = { displayId: number; alert: NotchAlert };

/**
 * Answering the agent from its alert. It takes the keyboard only once
 * pressed, as the user is typing in another app when an alert arrives, and Go
 * hands it back when the reply is sent, closed or left.
 *
 * A prompt menu plugs in here: it works on `text`, `write` and `inputRef`, for
 * `alert.reply`'s project and agent, and goes to the box as `menu`.
 */
export function NotchReply({ displayId, alert }: NotchReplyProps) {
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [draft] = useState(() => draftFor(alert));
  const [text, setText] = useState(draft.text);

  useEffect(() => {
    if (draft.held) void notchApi.setReply(displayId, "held");
  }, [displayId, draft]);

  const write = (next: string) => {
    setText(next);
    keepDraft(alert, { text: next, held: true });
  };

  return (
    <NotchReplyBox
      inputRef={inputRef}
      text={text}
      onChange={write}
      onPress={() => void notchApi.setReply(displayId, "typing").then(() => inputRef.current?.focus())}
      onBlur={() => void notchApi.setReply(displayId, text.trim() ? "held" : "closed")}
      onSend={() => {
        const body = text.trim();
        if (!body) return;
        write("");
        notchApi.reply(alert.id, body);
      }}
      onEscape={() => {
        letDraftGo(alert);
        notchApi.dismiss(alert.id);
      }}
    />
  );
}
