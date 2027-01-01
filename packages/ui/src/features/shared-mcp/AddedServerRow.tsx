import { LogIn } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ServerDot } from "./ServerDot";
import { ServerSignIn } from "./ServerSignIn";
import { ServerStatusText } from "./ServerStatusText";
import { serverTarget, toolsLine, usesSignIn } from "./serverLines";
import type { SharedServer } from "./sharedServers";
import { useServerSignIn } from "./useServerSignIn";

/** A server just added: whether it answers, and its sign-in when it asks for one. */
export function AddedServerRow({ server, machineId }: { server: SharedServer; machineId: string }) {
  const signIn = useServerSignIn(machineId, server);
  const needsSignIn = usesSignIn(server) && (server.status === "needs-auth" || !server.signedIn) && server.status !== "checking";
  return (
    <li className="px-4 py-3">
      <div className="flex min-h-9 items-center gap-3">
        <ServerDot server={server} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{server.name}</p>
          <p className="mt-0.5 truncate font-mono text-meta text-muted-foreground" data-truncate-title={serverTarget(server)}>
            {serverTarget(server)}
          </p>
        </div>
        {needsSignIn && !signIn.page ? (
          <Button size="sm" variant="secondary" disabled={signIn.starting} onClick={() => void signIn.start()}>
            <LogIn />
            Sign in
          </Button>
        ) : signIn.page ? null : (
          <p className="shrink-0 text-xs" role="status">
            <ServerStatusText server={server} />
            {server.status === "connected" && server.tools.length > 0 ? (
              <span className="text-muted-foreground"> · {toolsLine(server.tools.length)}</span>
            ) : null}
          </p>
        )}
      </div>
      {server.status === "failed" && server.detail ? (
        <p className="mt-1 select-text break-words pl-4.5 text-xs text-status-error">{server.detail}</p>
      ) : null}
      {signIn.page ? <ServerSignIn machineId={machineId} server={server} run={signIn} /> : null}
    </li>
  );
}
