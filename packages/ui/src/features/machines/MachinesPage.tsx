import { Plus, Server } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { SettingsGroup } from "@/features/settings/ui/SettingsGroup";
import { useMachines } from "@/lib/machines";
import { MachineCard } from "./MachineCard";
import { openAddMachine } from "./machineDialogs";
import { MachinePage } from "./MachinePage";
import { OpenToMachinesRow } from "./OpenToMachinesRow";
import { PhoneAccessRows } from "./phone";
import { useShownMachine } from "./shownMachine";
import { UseInBrowserRow } from "./UseInBrowserRow";

/** Settings › Machines. */
export function MachinesPage() {
  const machines = useMachines();
  const shownId = useShownMachine();
  const shown = machines.find((m) => m.id === shownId);
  if (shown) return <MachinePage machine={shown} />;
  return (
    <>
      {machines.length === 0 ? (
        <EmptyState
          look="compact"
          icon={Server}
          title="No machines yet"
          description="Add a spare computer or a cloud VM and run sessions on it. They keep going when this Mac sleeps."
          actions={[{ id: "add", label: "Add machine", icon: Plus, onClick: openAddMachine, primary: true }]}
        />
      ) : (
        <SettingsGroup
          title="Your machines"
          action={
            <Button size="sm" variant="outline" onClick={openAddMachine}>
              <Plus className="size-3.5" />
              Add machine
            </Button>
          }
        >
          {machines.map((m) => (
            <MachineCard key={m.id} machine={m} />
          ))}
        </SettingsGroup>
      )}
      <SettingsGroup title="This Mac">
        <UseInBrowserRow />
        <OpenToMachinesRow />
        <PhoneAccessRows />
      </SettingsGroup>
    </>
  );
}
