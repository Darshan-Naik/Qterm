import { useState } from "react";
import { toast } from "sonner";
import { openMcpLog } from "@/features/session-inspector/mcpLogTarget";
import { signInToMcpServer } from "@/features/session-inspector/mcpSignIn";
import { errorMessage } from "@/lib/errorMessage";
import { ChatMcpReconnect, ChatMcpToggle } from "./api";
import { needsFixing, serverLabel, serverName, serverStatus, type LiveServer } from "./liveServers";

type Place = {
  /** The live chat to act in; null without one. */
  chatId: string | null;
  /** The session shown, chat or terminal; "" in Settings with none. */
  sessionId: string;
  projectId: string;
  adapterId: string;
  hasLogs: boolean;
  /** A server changed in the chat. */
  onChanged: () => void;
};

export type ServerActions = {
  /** Set for a server the live chat reports. */
  chatId: string | null;
  busy: boolean;
  onSignIn?: () => void;
  onReconnect?: () => void;
  onToggle?: (on: boolean) => void;
  onLog?: () => void;
};

/** What can be done to a tool server, the same in the Session panel and in Settings. */
export function useServerActions({ chatId, sessionId, projectId, adapterId, hasLogs, onChanged }: Place) {
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (name: string, failed: string, work: () => Promise<{ ok: boolean; error?: string } | void>) => {
    setBusy(name);
    try {
      const res = await work();
      if (res && !res.ok) toast.error(res.error || failed);
      else if (res) onChanged();
    } catch (e) {
      toast.error(errorMessage(e, failed));
    } finally {
      setBusy(null);
    }
  };

  return (server: LiveServer): ServerActions => {
    const name = serverName(server);
    const label = serverLabel(server);
    const live = chatId ? server.live : undefined;
    const target = { sessionId, projectId, adapterId, server: name, label };
    const canSignIn = !!server.authCommand && !live?.disabled && serverStatus(server) === "needs-auth";
    const off = !!live?.disabled;
    return {
      chatId: live ? chatId : null,
      busy: busy === name,
      onSignIn: canSignIn
        ? () => void run(name, "Couldn't start the sign-in", async () => void (await signInToMcpServer(target)))
        : undefined,
      onReconnect:
        chatId && !canSignIn && !off && (needsFixing(server) || serverStatus(server) === "unknown")
          ? () => void run(name, `Couldn't reconnect ${label}`, () => ChatMcpReconnect(chatId, name))
          : undefined,
      onToggle:
        chatId && live?.canToggle
          ? (on) => void run(name, "Couldn't change that", () => ChatMcpToggle(chatId, live.name, on))
          : undefined,
      onLog: hasLogs || live?.hasLogs ? () => openMcpLog(target) : undefined,
    };
  };
}
