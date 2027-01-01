import { ExtensionMessageActions } from "@/features/extensions/ExtensionMessageActions";
import { useChatTimeline } from "./chatTimelineContext";

/** What extensions add to a message's own actions, where the session can be acted in. */
export function ChatExtensionActions({ role, itemId, text }: { role: "user" | "assistant"; itemId: string; text: string }) {
  const { sessionId, disabled } = useChatTimeline();
  if (disabled) return null;
  return <ExtensionMessageActions sessionId={sessionId} role={role} itemId={itemId} text={text} />;
}
