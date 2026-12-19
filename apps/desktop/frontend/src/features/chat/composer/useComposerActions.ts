import { useMemo } from "react";
import { Call } from "@wailsio/runtime";
import { toast } from "sonner";
import { promotePreviewSession } from "@/lib/sessions";
import { uiStore } from "@/store/ui";
import {
  ChatRemoveQueued,
  ChatRetract,
  ChatSend,
  ChatSendQueuedNow,
  ChatSteer,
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
      // Switch provider/model in place, updating sidebar & tab icons immediately.
      switchAgent: async (adapterId: string, model: string, customBrief?: string) => {
        const before = uiStore.get();
        const prevSession = before.sessions.find((s) => s.id === sessionId);
        const prevAgent = before.sessionAgents[sessionId];

        if (adapterId) {
          uiStore.set({
            sessions: before.sessions.map((s) =>
              s.id === sessionId ? { ...s, adapterId, agentCli: adapterId } : s
            ),
            sessionAgents: { ...before.sessionAgents, [sessionId]: adapterId },
          });
        }

        try {
          if (customBrief && customBrief.trim()) {
            await Call.ByName(
              "main.App.ChatSwitchAdapterWithBrief",
              sessionId,
              adapterId,
              model,
              customBrief.trim()
            );
          } else {
            await ChatSwitchAdapter(sessionId, adapterId, model);
          }
        } catch (err) {
          // Restore previous provider metadata if backend refused the switch.
          const cur = uiStore.get();
          const nextAgents = { ...cur.sessionAgents };
          if (prevAgent) nextAgents[sessionId] = prevAgent;
          else delete nextAgents[sessionId];
          uiStore.set({
            sessions: prevSession
              ? cur.sessions.map((s) =>
                  s.id === sessionId
                    ? { ...s, adapterId: prevSession.adapterId, agentCli: prevSession.agentCli }
                    : s
                )
              : cur.sessions,
            sessionAgents: nextAgents,
          });
          toast.error(errorText(err, "Could not switch provider"));
          throw err;
        }
      },
    }),
    [sessionId, onSent]
  );
}
