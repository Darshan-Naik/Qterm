import { memo } from "react";
import { ChatMarkdown } from "./ChatMarkdown";
import type { ChatItem } from "./types";

/** A message a background agent sent back into the conversation. */
export const ChatReportCard = memo(function ChatReportCard({ item }: { item: ChatItem }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-xs text-muted-foreground">Message from a background agent</p>
      <div className="text-read leading-relaxed">
        <ChatMarkdown source={item.text || ""} />
      </div>
    </div>
  );
});
