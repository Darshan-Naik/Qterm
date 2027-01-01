import { useState, type FormEvent } from "react";
import { Copy, ExternalLink, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { openWebLink } from "@/features/browser/openLink";
import { SettingsGroup } from "@/features/settings/ui/SettingsGroup";
import { errorMessage } from "@/lib/errorMessage";
import { useMachinePorts, type PortServer } from "@/lib/machinePorts";
import { MachineForward, MachineStopForward } from "../../../wailsjs/go/main/App";
import { MachineRow } from "./MachineRow";

const about = (server: PortServer | undefined) =>
  server ? [server.program, server.folder?.split("/").pop()].filter(Boolean).join(" · ") : "";

/** The servers running on a machine, and opening them on this computer. */
export function MachinePorts({ machineId }: { machineId: string }) {
  const { ports, reload } = useMachinePorts(machineId);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(0);
  const forwards = ports?.forwards ?? [];
  const waiting = (ports?.servers ?? []).filter((s) => !forwards.some((f) => f.port === s.port));

  const open = async (port: number) => {
    setBusy(port);
    try {
      await MachineForward(machineId, port, 0);
      setTyped("");
    } catch (e) {
      toast.error(errorMessage(e, `Couldn't open port ${port}`));
    } finally {
      setBusy(0);
      void reload();
    }
  };
  const close = (port: number) =>
    void MachineStopForward(machineId, port).catch((e) => toast.error(errorMessage(e, "Couldn't close it")));
  const add = (e: FormEvent) => {
    e.preventDefault();
    const port = Number(typed);
    if (Number.isInteger(port) && port > 0 && port < 65536) void open(port);
    else toast.error("A port is a number from 1 to 65535.");
  };

  return (
    <SettingsGroup title="Ports">
      {forwards.map((f) => {
        const url = `http://localhost:${f.local}`;
        const what = about(ports?.servers.find((s) => s.port === f.port));
        return (
          <MachineRow
            key={f.port}
            name={f.open ? <span className="select-text">localhost:{f.local}</span> : `Port ${f.port}`}
            hint={
              f.problem ||
              (f.open ? [f.local === f.port ? "" : `Port ${f.port} there`, what].filter(Boolean).join(" · ") || "Open on this Mac" : "Opening…")
            }
            control={
              <>
                {f.open ? (
                  <>
                    <Button size="sm" variant="outline" onClick={(e) => openWebLink(url, e)}>
                      <ExternalLink className="size-3.5" />
                      Open
                    </Button>
                    <IconButton
                      size="md"
                      label="Copy address"
                      onClick={() =>
                        void navigator.clipboard.writeText(url).then(
                          () => toast.success("Address copied"),
                          () => toast.error("Couldn't copy the address")
                        )
                      }
                    >
                      <Copy />
                    </IconButton>
                  </>
                ) : f.problem ? null : (
                  <Loader2 className="size-3.5 animate-spin text-muted-foreground" />
                )}
                <IconButton size="md" label={`Close port ${f.port}`} onClick={() => close(f.port)}>
                  <X />
                </IconButton>
              </>
            }
          />
        );
      })}
      {waiting.map((s) => (
        <MachineRow
          key={s.port}
          name={`Port ${s.port}`}
          hint={about(s) || "Running there"}
          control={
            <Button size="sm" variant="outline" disabled={busy !== 0} onClick={() => void open(s.port)}>
              {busy === s.port ? "Opening…" : "Open here"}
            </Button>
          }
        />
      ))}
      <MachineRow
        name="Open another port"
        hint="A server running there is then at localhost on this Mac. Links to localhost in its sessions do this by themselves."
        control={
          <form className="flex items-center gap-2" onSubmit={add}>
            <Input
              value={typed}
              onChange={(e) => setTyped(e.target.value.replace(/\D/g, "").slice(0, 5))}
              inputMode="numeric"
              placeholder="3000"
              aria-label="Port"
              className="h-7 w-20"
            />
            <Button size="sm" type="submit" variant="outline" disabled={!typed || busy !== 0}>
              {busy !== 0 && busy === Number(typed) ? "Opening…" : "Open"}
            </Button>
          </form>
        }
      />
    </SettingsGroup>
  );
}
