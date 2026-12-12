import { useCallback } from "react";
import { toast } from "sonner";
import { openSessionInspector } from "@/features/session-inspector";
import { ChatMcpReconnect } from "@/features/session-inspector/api";
import { normalizeAgentId } from "@/features/sidebar/AgentIcon";
import { useUI } from "@/store/ui";
import { BrowserOpenURL } from "../../../wailsjs/runtime/runtime";
import { ChatRetry } from "../../../wailsjs/go/main/App";
import { runInTerminal } from "./runInTerminal";
import type { ChatFix } from "./types";

// The agent CLI's own sign-in, for agents whose fix doesn't carry one.
const SIGN_IN_COMMAND: Record<string, string> = {
  claude: "claude auth login",
  codex: "codex login",
};

function errorText(e: unknown, fallback: string): string {
  return String((e as { message?: string })?.message || e || fallback);
}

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
          toast.error(errorText(e, "Couldn't open a terminal"));
          return false;
        }
      };
      const reconnect = async (server?: string) => {
        if (!server) return false;
        try {
          const res = await ChatMcpReconnect(sessionId, server);
          if (!res.ok) toast.error(res.error || "Couldn't reconnect");
          return res.ok;
        } catch (e) {
          toast.error(errorText(e, "Couldn't reconnect"));
          return false;
        }
      };

      switch (fix.kind) {
        case "sign-in": {
          const command = fix.command || SIGN_IN_COMMAND[normalizeAgentId(adapterId)];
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
        case "reconnect":
          return reconnect(fix.server);
        case "authenticate": {
          if (fix.command) return inTerminal(fix.label ? `Sign in to ${fix.label}` : "Sign in", fix.command);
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
          openSessionInspector();
          return false;
        case "retry":
          try {
            await ChatRetry(sessionId);
          } catch (e) {
            toast.error(errorText(e, "Couldn't retry"));
          }
          return false;
        default:
          return false;
      }
    },
    [sessionId, paneId, projectId, cwd, adapterId]
  );
}
