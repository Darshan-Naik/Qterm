import { toast } from "sonner";
import type { Device } from "@bindings/qterm/internal/phonedoor/models.js";
import { Button } from "@/components/ui/button";
import { RelativeTime } from "@/components/ui/relative-time";
import { confirm } from "@/lib/confirm";
import { errorMessage } from "@/lib/errorMessage";
import { formatTime } from "@/lib/formatTime";
import { RemovePhone } from "../../../../wailsjs/go/main/App";
import { MachineRow } from "../MachineRow";

const inLine = (at: number, now: number) => formatTime(at, now).replace("Just", "just");

/** A device that was let in. Only the Mac itself can take it off. */
export function PhoneDeviceRow({ device, canRemove }: { device: Device; canRemove: boolean }) {
  const remove = async () => {
    const sure = await confirm({
      title: `Remove ${device.name}?`,
      description: "If it has Qterm open, that closes at once. To use it again you have to add it again.",
      confirmLabel: "Remove",
      destructive: true,
    });
    if (!sure) return;
    try {
      await RemovePhone(device.id);
    } catch (e) {
      toast.error(errorMessage(e, "Could not remove it"));
    }
  };
  return (
    <MachineRow
      name={device.name}
      hint={
        <>
          {device.here ? (
            "Open there now"
          ) : (
            <>
              Last seen <RelativeTime at={device.seenAt} format={inLine} />
            </>
          )}
          {" · "}Added <RelativeTime at={device.addedAt} format={inLine} />
        </>
      }
      control={
        canRemove ? (
          <Button size="sm" variant="ghost" onClick={() => void remove()}>
            Remove
          </Button>
        ) : null
      }
    />
  );
}
