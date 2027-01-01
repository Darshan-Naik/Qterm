import { useState } from "react";
import { Button } from "@/components/ui/button";
import { SettingsGroup } from "@/features/settings/ui/SettingsGroup";
import { FoundServerRow } from "./FoundServerRow";
import { shareAllServers } from "./manageServers";
import { foundKey } from "./serverLines";
import type { FoundServer } from "./sharedServers";

/** The servers in the agents' own settings, each of which only its own agents have. */
export function FoundServers({ found, machineId }: { found: readonly FoundServer[]; machineId: string }) {
  const [moving, setMoving] = useState(false);
  if (found.length === 0) return null;
  const movable = found.filter((s) => s.canMove && !s.project && !s.shared);
  const moveAll = async () => {
    setMoving(true);
    await shareAllServers(machineId, movable);
    setMoving(false);
  };

  return (
    <div>
      <SettingsGroup
        title={machineId ? "In its agents" : "In your agents"}
        action={
          movable.length > 1 ? (
            <Button size="sm" variant="outline" disabled={moving} onClick={() => void moveAll()}>
              {moving ? "Moving…" : "Move all"}
            </Button>
          ) : undefined
        }
      >
        {found.map((server) => (
          <FoundServerRow key={foundKey(server)} server={server} machineId={machineId} disabled={moving} />
        ))}
      </SettingsGroup>
      {movable.length > 0 ? (
        <p className="mt-2 px-1 text-xs leading-relaxed text-muted-foreground">
          Moving one takes it out of those agents' own settings, and every agent gets it from Qterm.
        </p>
      ) : null}
    </div>
  );
}
