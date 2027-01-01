import { Settings2 } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { openSettings } from "@/store/ui";

/** The way from the picker to Settings › Providers. */
export function ManageAgentsButton({ size, onManage }: { size: "sm" | "lg"; onManage: () => void }) {
  return (
    <IconButton
      label="Manage providers"
      size={size}
      className="[&_svg]:size-3.5"
      onClick={() => {
        onManage();
        openSettings("agent");
      }}
    >
      <Settings2 />
    </IconButton>
  );
}
