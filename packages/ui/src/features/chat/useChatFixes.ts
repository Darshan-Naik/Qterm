import { useCallback } from "react";
import { toast } from "sonner";
import { openMcpLog, openSessionInspector, signInToMcpServer } from "@/features/session-inspector";
import { ChatMcpReconnect } from "@/features/session-inspector/api";
import { errorMessage } from "@/lib/errorMessage";
import { machineOfPath } from "@/lib/machineNames";
import { providerSignInCommand } from "@/lib/providers";
import { useUI } from "@/store/ui";
import { BrowserOpenURL } from "../../../wailsjs/runtime/runtime";
import { ChatRetry } from "../../../wailsjs/go/main/App";
import { runInTerminal } from "./runInTerminal";
import { runAgentInstaller, runAgentSignIn } from "@/features/agent-installs";
import { signInToAccount } from "@/features/agent-accounts";
import type { ChatFix } from "./types";

function safeUrl(raw?: string): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Does what a failure's button offers. Resolves true when the fix went through. */
export function useChatFixes(sessionId: string, paneId?: string) {
  const projectId = useUI((s) => s.sessions.find((x) => x.id === sessionId)?.projectId || "");
  const cwd = useUI((s) => s.sessions.find((x) => x.id === sessionId)?.cwd || "");
  // An agent is installed and signed in to where the chat runs.
  const machineId = machineOfPath(cwd);
  const accountId = useUI((s) => s.sessions.find((x) => x.id === sessionId)?.accountId);
  const adapterId = useUI(
    (s) => s.sessions.find((x) => x.id === sessionId)?.adapterId || s.sessionAgents[sessionId] || ""
  );

  return useCallback(
    async (fix: ChatFix): Promise<boolean> => {
      const inTerminal = async (name: string, command: string) => {
        try {
          await runInTerminal({ projectId, cwd, name, command, besidePaneId: paneId });
          return true;
        } catch (e) {
          toast.error(errorMessage(e, "Couldn't open a terminal"));
          return false;
        }
      };
      const mcpServer = (server: string) => ({ sessionId, projectId, adapterId, server, label: fix.label || server });
      const reconnect = async (server?: string) => {
        if (!server) return false;
        try {
          const res = await ChatMcpReconnect(sessionId, server);
          if (!res.ok) toast.error(res.error || "Couldn't reconnect");
          return res.ok;
        } catch (e) {
          toast.error(errorMessage(e, "Couldn't reconnect"));
          return false;
        }
      };

      switch (fix.kind) {
        case "sign-in": {
          // Main watches a sign-in it started, and tries waiting chats again after.
          if (adapterId && accountId) return signInToAccount(adapterId, accountId, machineId, paneId);
          if (adapterId && providerSignInCommand(adapterId)) return runAgentSignIn(adapterId, paneId, machineId);
          const command = fix.command;
          if (!command) {
            toast.error("No sign-in command for this agent");
            return false;
          }
          const ok = await inTerminal("Sign in", command);
          if (ok) toast.message("Finish signing in in the terminal, then retry");
          return ok;
        }
        case "run":
          return fix.command ? inTerminal(fix.label || "Fix", fix.command) : false;
        case "install":
          return adapterId ? runAgentInstaller(adapterId, paneId, machineId) : false;
        case "reconnect":
          return reconnect(fix.server);
        case "authenticate": {
          if (fix.command && fix.server) return signInToMcpServer(mcpServer(fix.server), paneId);
          const url = safeUrl(fix.url);
          if (url) {
            BrowserOpenURL(url);
            return false;
          }
          return reconnect(fix.server);
        }
        case "open": {
          const url = safeUrl(fix.url);
          if (url) BrowserOpenURL(url);
          return false;
        }
        case "logs":
          if (fix.server) openMcpLog(mcpServer(fix.server));
          else openSessionInspector();
          return false;
        case "retry":
          try {
            await ChatRetry(sessionId);
          } catch (e) {
            toast.error(errorMessage(e, "Couldn't retry"));
          }
          return false;
        default:
          return false;
      }
    },
    [sessionId, paneId, projectId, cwd, adapterId, accountId, machineId]
  );
}
