import { useEffect, useRef, useState } from "react";
import { PlainTokenChip } from "@/features/prompt/PlainTokenChip";
import type { PromptInputHandle } from "@/features/prompt/PromptInput";
import { usePromptMenuParts } from "@/features/prompt/usePromptMenuParts";
import { usePromptTyping } from "@/features/prompt/usePromptTyping";
import { NotchReplyBox } from "./NotchReplyBox";
import { notchApi } from "./notchApi";
import { draftFor, keepDraft, letDraftGo } from "./replyDrafts";
import type { NotchAlert } from "./types";
import { useReplySources } from "./useReplySources";

type NotchReplyProps = { displayId: number; alert: NotchAlert };

/**
 * Answering the agent from its alert. It takes the keyboard only once
 * pressed, as the user is typing in another app when an alert arrives, and Go
 * hands it back when the reply is sent, closed or left.
 */
export function NotchReply({ displayId, alert }: NotchReplyProps) {
  const inputRef = useRef<PromptInputHandle>(null);
  const [draft] = useState(() => draftFor(alert));
  const [text, setText] = useState(draft.text);

  useEffect(() => {
    if (draft.held) void notchApi.setReply(displayId, "held");
  }, [displayId, draft]);

  const write = (next: string) => {
    setText(next);
    keepDraft(alert, { text: next, held: true });
  };

  const typing = usePromptTyping(text);
  // Names are wanted for the chips too, so from the first word on.
  const sources = useReplySources(alert.reply, text.trim() !== "", typing.trigger);
  const menu = usePromptMenuParts({
    value: text,
    onChange: write,
    inputRef,
    placement: "inline",
    typing,
    Chip: PlainTokenChip,
    ...sources,
  });

  return (
    <NotchReplyBox
      inputRef={inputRef}
      text={text}
      menu={menu}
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
