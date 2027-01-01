import { ArrowLeft, FolderPlus, SquareTerminal } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { ProvidersPanel } from "@/features/settings/providers/ProvidersPanel";
import { SettingsGroup } from "@/features/settings/ui/SettingsGroup";
import { SharedMcpPanel, SharedServerPage, useSharedServers, useShownServer } from "@/features/shared-mcp";
import { errorMessage } from "@/lib/errorMessage";
import { machineStatusLine, machineSystem, machineTone, type Machine } from "@/lib/machineNames";
import { MachineSetManual } from "../../../wailsjs/go/main/App";
import {
  connectMachine,
  disconnectMachine,
  moveMachine,
  openTerminalOn,
  removeMachine,
  renameMachine,
  updateMachine,
} from "./manageMachine";
import { openMachineFolder } from "./machineDialogs";
import { MachineDot } from "./MachineDot";
import { MachinePorts } from "./MachinePorts";
import { MachinePower } from "./MachinePower";
import { MachineSignIn } from "./MachineSignIn";
import { showMachine } from "./shownMachine";
import { MachineRow } from "./MachineRow";

/** One machine's own settings: the connection to it, its agents and accounts, and taking it out. */
export function MachinePage({ machine: m }: { machine: Machine }) {
  const connected = m.status === "connected";
  const busy = machineTone(m.status) === "busy";
  const shared = useSharedServers(m.id, connected);
  const shownServerId = useShownServer(m.id);
  const shownServer = connected ? shared.servers?.find((s) => s.id === shownServerId) : undefined;
  const remove = async (uninstall: boolean) => {
    if (await removeMachine(m, uninstall)) showMachine("");
  };

  if (shownServer) {
    return (
      <SharedServerPage
        key={shownServer.id}
        server={shownServer}
        servers={shared.servers ?? []}
        agents={shared.agents}
        machineId={m.id}
        backTo={m.name}
      />
    );
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <Button size="sm" variant="ghost" className="-ml-2 px-2 text-muted-foreground" onClick={() => showMachine("")}>
            <ArrowLeft className="size-3.5" />
            Machines
          </Button>
          <MachineDot status={m.status} />
          <h2 className="truncate text-base font-semibold tracking-tight">{m.name}</h2>
        </div>
        {connected ? (
          <>
            <Button size="sm" variant="outline" onClick={() => void openTerminalOn(m)}>
              <SquareTerminal className="size-3.5" />
              Open terminal
            </Button>
            <Button size="sm" variant="outline" onClick={() => openMachineFolder(m.id)}>
              <FolderPlus className="size-3.5" />
              Add project
            </Button>
          </>
        ) : null}
      </div>

      <SettingsGroup title="Connection">
        <MachineRow
          name="Status"
          hint={machineStatusLine(m)}
          control={
            m.status === "off" || (!connected && !busy) ? (
              m.signIn === "password" ? null : (
                <Button size="sm" variant="outline" onClick={() => connectMachine(m)}>
                  {m.status === "off" ? "Connect" : "Try again"}
                </Button>
              )
            ) : (
              <Button size="sm" variant="outline" onClick={() => disconnectMachine(m)}>
                Disconnect
              </Button>
            )
          }
        >
          {m.signIn ? <MachineSignIn machine={m} /> : null}
        </MachineRow>
        <MachineRow
          name="Name"
          hint={m.name}
          control={
            <Button size="sm" variant="ghost" onClick={() => void renameMachine(m)}>
              Rename
            </Button>
          }
        />
        <MachineRow
          name="Address"
          hint={<span className="select-text">{m.address}</span>}
          control={
            <Button size="sm" variant="ghost" onClick={() => void moveMachine(m)}>
              Change
            </Button>
          }
        />
        <MachineRow
          name="Connect when Qterm opens"
          hint="Off, it waits in the sidebar until you connect."
          control={
            <Switch
              checked={!m.manual}
              aria-label="Connect when Qterm opens"
              onCheckedChange={(on) =>
                void MachineSetManual(m.id, !on).catch((e) => toast.error(errorMessage(e, "Could not change that")))
              }
            />
          }
        />
        {m.version ? (
          <MachineRow
            name={m.app ? "Qterm app" : "Qterm"}
            hint={[`Version ${m.version}`, machineSystem(m), m.app ? "Updated on that computer" : ""].filter(Boolean).join(" · ")}
            control={
              m.updateWaiting ? (
                <Button size="sm" variant="outline" onClick={() => void updateMachine(m)}>
                  Update now
                </Button>
              ) : undefined
            }
          />
        ) : null}
        {connected && m.os === "darwin" ? <MachinePower machineId={m.id} /> : null}
      </SettingsGroup>

      {connected ? <MachinePorts machineId={m.id} /> : null}

      {connected ? (
        <>
          <ProvidersPanel key={m.id} machineId={m.id} />
          <SharedMcpPanel key={`mcp-${m.id}`} machineId={m.id} data={shared} />
        </>
      ) : (
        <p className="rounded-lg border border-dashed border-border/60 px-5 py-6 text-center text-xs text-muted-foreground">
          Its agents and accounts are here once it is connected.
        </p>
      )}

      <SettingsGroup title="Remove">
        <MachineRow
          name="Remove from Qterm"
          hint="Its sessions keep running there, and are back if you add it again."
          control={
            <Button size="sm" variant="outline" onClick={() => void remove(false)}>
              Remove
            </Button>
          }
        />
        {connected && !m.app ? (
          <MachineRow
            name="Uninstall from that computer"
            hint="Ends its sessions and deletes Qterm's program there. Project folders are kept."
            control={
              <Button size="sm" variant="destructive" onClick={() => void remove(true)}>
                Uninstall
              </Button>
            }
          />
        ) : null}
      </SettingsGroup>
    </>
  );
}
