import { useEffect, useRef, useState } from "react";
import { AnimatePresence } from "motion/react";
import { ArrowLeft, LogIn, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RelativeTime } from "@/components/ui/relative-time";
import { SettingsGroup } from "@/features/settings/ui/SettingsGroup";
import { formatTime } from "@/lib/formatTime";
import { cn } from "@/lib/utils";
import { EditServerDialog } from "./EditServerDialog";
import { checkServer, removeServer, signOutServer, switchServerAgent } from "./manageServers";
import { ServerAgentRow } from "./ServerAgentRow";
import { ServerDetail } from "./ServerDetail";
import { ServerDot } from "./ServerDot";
import { ServerSignIn } from "./ServerSignIn";
import { ServerStatusText } from "./ServerStatusText";
import { ServerTools } from "./ServerTools";
import { serverTarget, usesSignIn } from "./serverLines";
import type { ServerAgent, SharedServer } from "./sharedServers";
import { showSharedServer } from "./shownServer";
import { useServerSignIn } from "./useServerSignIn";

const inSentence = (at: number, now: number) => formatTime(at, now).replace("Just", "just");

type SharedServerPageProps = {
  server: SharedServer;
  agents: readonly ServerAgent[];
  machineId: string;
  /** All of them, this one too. */
  servers: readonly SharedServer[];
  /** Where it is gone back to. */
  backTo: string;
};

/** One shared server: how it is doing, how it is reached, and which agents get it. */
export function SharedServerPage({ server, agents, machineId, servers, backTo }: SharedServerPageProps) {
  const [editing, setEditing] = useState(false);
  const back = useRef<HTMLButtonElement>(null);
  const signIn = useServerSignIn(machineId, server);
  const checking = server.status === "checking";
  const needsSignIn = server.status === "needs-auth" || !server.signedIn;
  const keys = Object.keys(server.type === "stdio" ? server.env : server.headers);

  // It takes the place of a list that may have been scrolled.
  useEffect(() => {
    back.current?.focus({ preventScroll: true });
    back.current?.closest("[data-settings-page]")?.parentElement?.scrollIntoView({ block: "start" });
  }, []);

  const list = () => showSharedServer(null);
  const remove = async () => {
    if (await removeServer(machineId, server)) list();
  };

  return (
    <>
      <div className="flex min-w-0 items-center gap-2">
        <Button ref={back} size="sm" variant="ghost" className="-ml-2 shrink-0 px-2 text-muted-foreground" onClick={list}>
          <ArrowLeft className="size-3.5" />
          {backTo}
        </Button>
        <ServerDot server={server} />
        <h2 className="truncate text-base font-semibold tracking-tight" data-truncate-title={server.name}>
          {server.name}
        </h2>
      </div>

      <SettingsGroup title="Connection">
        <ServerDetail
          name="Status"
          hint={
            <>
              <ServerStatusText server={server} />
              {server.checkedAt > 0 && !checking ? (
                <>
                  {" · Checked "}
                  <RelativeTime at={server.checkedAt} format={inSentence} />
                </>
              ) : null}
              {server.detail && !checking && server.status !== "connected" ? (
                <span className="mt-0.5 block select-text break-words">{server.detail}</span>
              ) : null}
            </>
          }
          control={
            <Button size="sm" variant="outline" disabled={checking} onClick={() => void checkServer(machineId, server.id)}>
              <RefreshCw className={cn("size-3.5", checking && "animate-spin")} />
              Check connection
            </Button>
          }
        />
        {usesSignIn(server) ? (
          <ServerDetail
            name="Sign-in"
            hint={needsSignIn ? "Sign in once in your browser, for every agent." : "Signed in, for every agent."}
            control={
              signIn.page ? null : needsSignIn ? (
                <Button size="sm" disabled={signIn.starting} onClick={() => void signIn.start()}>
                  <LogIn />
                  {server.signedIn ? "Sign in again" : "Sign in"}
                </Button>
              ) : (
                <>
                  <Button size="sm" variant="ghost" onClick={() => void signOutServer(machineId, server)}>
                    Sign out
                  </Button>
                  <Button size="sm" variant="outline" disabled={signIn.starting} onClick={() => void signIn.start()}>
                    Sign in again
                  </Button>
                </>
              )
            }
          >
            {signIn.page ? <ServerSignIn machineId={machineId} server={server} run={signIn} /> : null}
          </ServerDetail>
        ) : null}
        <ServerDetail
          name={server.type === "stdio" ? "Command" : "Address"}
          hint={<span className="select-text break-all font-mono text-meta">{serverTarget(server)}</span>}
          control={
            <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
              Edit
            </Button>
          }
        />
        {keys.length > 0 ? (
          <ServerDetail
            name={server.type === "stdio" ? "Environment" : "Headers"}
            hint={<span className="select-text break-words font-mono text-meta">{keys.join(", ")}</span>}
          />
        ) : null}
      </SettingsGroup>

      {server.tools.length > 0 ? <ServerTools tools={server.tools} /> : null}

      {agents.length > 0 ? (
        <SettingsGroup title="Agents" action={<span className="text-meta text-muted-foreground">Changes apply to new sessions.</span>}>
          {agents.map((agent) => (
            <ServerAgentRow
              key={agent.adapterId}
              agent={agent}
              on={!server.offFor.includes(agent.adapterId)}
              onChange={(on) => void switchServerAgent(machineId, server, agent.adapterId, on)}
            />
          ))}
        </SettingsGroup>
      ) : null}

      <SettingsGroup title="Remove">
        <ServerDetail
          name="Remove from Qterm"
          hint="New sessions no longer get it. Its saved keys and sign-in are deleted."
          control={
            <Button size="sm" variant="destructive" onClick={() => void remove()}>
              Remove
            </Button>
          }
        />
      </SettingsGroup>

      <AnimatePresence>
        {editing ? <EditServerDialog server={server} machineId={machineId} taken={servers.filter((s) => s.id !== server.id).map((s) => s.name)} onClose={() => setEditing(false)} /> : null}
      </AnimatePresence>
    </>
  );
}
