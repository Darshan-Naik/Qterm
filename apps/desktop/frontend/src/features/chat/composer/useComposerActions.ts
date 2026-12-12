import { useMemo } from "react";
import { toast } from "sonner";
import { promotePreviewSession } from "@/lib/sessions";
import {
  ChatRemoveQueued,
  ChatRetract,
  ChatSend,
  ChatSendQueuedNow,
  ChatSwitchAdapter,
  ChatTakeQueued,
} from "../../../../wailsjs/go/main/App";
import type { ChatImage, ChatTakenMessage } from "../types";

const errorText = (err: unknown, fallback: string) =>
  String((err as { message?: string })?.message || err || fallback);

/** Says which attachments the agent couldn't take. */
function reportDropped(res: { droppedImages?: number; droppedPdfs?: number } | null | undefined) {
  if (res?.droppedImages) toast.error("The agent can't read images, so they were left out");
  if (res?.droppedPdfs) toast.error("The agent can't read PDFs, so they were left out");
}

/** What the chat composer does for one session. */
export function useComposerActions(sessionId: string, onSent?: () => void) {
  return useMemo(
    () => ({
      // A send the agent couldn't take shows as a recovery card; only a
      // refused send (a managed session) rejects here.
      send: async (text: string, images: ChatImage[]) => {
        promotePreviewSession(sessionId);
        onSent?.();
        reportDropped(await ChatSend(sessionId, text, images));
      },
      sendQueuedNow: (id: string) => {
        onSent?.();
        void ChatSendQueuedNow(sessionId, id).catch((err) => toast.error(errorText(err, "Could not send")));
      },
      removeQueued: (id: string) => {
        void ChatRemoveQueued(sessionId, id).catch((err) => toast.error(errorText(err, "Could not remove")));
      },
      takeQueued: (id: string) => ChatTakeQueued(sessionId, id) as Promise<ChatTakenMessage | null>,
      retract: () => ChatRetract(sessionId) as Promise<ChatTakenMessage | null>,
      // Another agent continues this chat in place.
      switchAgent: (adapterId: string, model: string) => {
        void ChatSwitchAdapter(sessionId, adapterId, model).catch((err) =>
          toast.error(errorText(err, "Could not switch agent"))
        );
      },
    }),
    [sessionId, onSent]
  );
}
