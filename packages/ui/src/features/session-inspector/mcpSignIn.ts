import { openSetupTerminal } from "@/features/agent-installs/openSetupTerminal";
import { SignInToMcpServer } from "../../../wailsjs/go/main/App";

/** How a tool server's sign-in went, as main sends it. */
export type McpSignInResult = {
  projectId: string;
  adapterId: string;
  sessionId?: string;
  server: string;
  label: string;
  ok: boolean;
  /** Signed in, but the server didn't connect again in the chat. */
  error?: string;
};

export const MCP_SIGN_IN = "mcp:sign-in";

/**
 * Signs in to a tool server in a terminal (it opens a browser). Main connects
 * the server again once that is done, and McpSignInListener says so. True once
 * the terminal is open.
 */
export function signInToMcpServer(
  target: {
    sessionId: string;
    projectId: string;
    adapterId: string;
    server: string;
    label: string;
  },
  besidePaneId?: string,
): Promise<boolean> {
  return openSetupTerminal(
    () => SignInToMcpServer(target.sessionId, target.projectId, target.adapterId, target.server, target.label),
    "Couldn't start the sign-in",
    besidePaneId,
  );
}
