import { memo } from "react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { errorMessage } from "@/lib/errorMessage";
import { ChatSetAutoContinue } from "../../../wailsjs/go/main/App";
import { useChatTimeline } from "./chatTimelineContext";
import type { ChatItem } from "./types";

/** Carry the stopped turn on by itself once the usage limit resets. */
export const ChatLimitSwitch = memo(function ChatLimitSwitch({ item }: { item: ChatItem }) {
  const { sessionId, disabled } = useChatTimeline();
  const on = !!item.limit?.autoContinue;
  return (
    <label className="flex items-center gap-2 pt-2 text-[12px] text-foreground/90">
      <Switch
        checked={on}
        disabled={disabled}
        onCheckedChange={(next) => {
          void ChatSetAutoContinue(sessionId, item.id, next).catch((e) =>
            toast.error(errorMessage(e, "Couldn't change that"))
          );
        }}
        aria-label="Continue automatically when the limit resets"
      />
      <span>
        Continue automatically when the limit resets
        {on ? <span className="text-muted-foreground"> while the app stays open</span> : null}
      </span>
    </label>
  );
});
