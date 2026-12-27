import { useMemo } from "react";
import { toast } from "sonner";
import { errorMessage as errorText } from "@/lib/errorMessage";
import { promotePreviewSession } from "@/lib/sessions";
import {
  ChatRemoveQueued,
  ChatRetract,
  ChatSend,
  ChatSendQueuedNow,
  ChatSteer,
  ChatTakeQueued,
} from "../../../../wailsjs/go/main/App";
import type { ChatImage, ChatTakenMessage } from "../types";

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
      // Mid-turn it steers the running turn unless `queue` holds it for after.
      send: async (text: string, images: ChatImage[], opts?: { queue?: boolean }) => {
        promotePreviewSession(sessionId);
        onSent?.();
        const res = opts?.queue
          ? await ChatSend(sessionId, text, images)
          : await ChatSteer(sessionId, text, images);
        reportDropped(res);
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
    }),
    [sessionId, onSent]
  );
}
