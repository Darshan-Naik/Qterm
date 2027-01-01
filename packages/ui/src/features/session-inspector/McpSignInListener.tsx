import { useEffect } from "react";
import { toast } from "sonner";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { MCP_SIGN_IN, type McpSignInResult } from "./mcpSignIn";

const on = EventsOn as unknown as (event: string, handler: (payload: McpSignInResult) => void) => (() => void) | undefined;

/** Says how signing in to a tool server went, wherever it was started. */
export function McpSignInListener() {
  useEffect(() => {
    const off = on(MCP_SIGN_IN, (r) => {
      if (!r.ok) toast.error(`Signing in to ${r.label} didn't finish`);
      else if (r.error) toast.error(`Signed in to ${r.label}, but it didn't connect`, { description: r.error });
      else toast.success(`Signed in to ${r.label}`);
    });
    return () => off?.();
  }, []);
  return null;
}
