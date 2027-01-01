import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Segmented } from "@/components/ui/segmented";
import { KEEP_AWAKE_OPTIONS, type KeepAwakeMode } from "@/features/keep-awake";
import { errorMessage } from "@/lib/errorMessage";
import { callOn } from "@/lib/onMachine";
import { MachineRow } from "./MachineRow";

/** Whether a machine stays awake: asleep, it can't be reached. */
export function MachinePower({ machineId }: { machineId: string }) {
  const [mode, setMode] = useState<KeepAwakeMode | null>(null);
  useEffect(() => {
    let alive = true;
    void callOn<{ mode: KeepAwakeMode }>(machineId, "KeepAwakeStatus")
      .then((status) => alive && setMode(status.mode))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [machineId]);

  const change = async (next: KeepAwakeMode) => {
    const before = mode;
    setMode(next);
    try {
      await callOn(machineId, "SetKeepAwakeMode", next);
    } catch (e) {
      setMode(before);
      toast.error(errorMessage(e, "Could not change that"));
    }
  };

  return (
    <MachineRow
      name="Keep it awake"
      hint="Asleep, it can't be reached and its agents stop until it wakes."
      control={<Segmented label="Keep it awake" value={mode} options={KEEP_AWAKE_OPTIONS} disabled={!mode} onChange={(next) => void change(next)} />}
    />
  );
}
