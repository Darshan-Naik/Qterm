import { useEffect, useState } from "react";
import { Check, RotateCw, SlidersHorizontal, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { BrowserDevices, BrowserSetDevice } from "../../../wailsjs/go/main/App";
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";
import { prompt } from "@/lib/prompt";
import { errorText } from "./address";
import type { BrowserDevice, BrowserTab } from "./types";

let known: BrowserDevice[] = [];

/** The screen a page is sized to. */
export function ScreenSizeMenu({ tab, disabled }: { tab: BrowserTab | null; disabled: boolean }) {
  const [devices, setDevices] = useState(known);
  useEffect(() => {
    if (known.length > 0) return;
    void BrowserDevices()
      .then((list) => setDevices((known = ((list as BrowserDevice[] | null) ?? []).slice())))
      .catch(() => undefined);
  }, []);

  const device = tab?.device;
  const pick = (id: string) => {
    if (tab) void BrowserSetDevice(tab.id, id).catch((e) => toast.error(errorText(e, "Couldn't change the screen size")));
  };
  const askSize = async () => {
    const size = await prompt({
      title: "Custom screen size",
      description: "Width and height in pixels (240 to 4000).",
      placeholder: "390x844",
      defaultValue: device ? `${device.width}x${device.height}` : "390x844",
      confirmLabel: "Apply",
    });
    if (size?.trim()) pick(size.trim());
  };

  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger disabled={disabled}>
        <Smartphone className="size-3.5" />
        <span className="flex-1">Screen size</span>
        {device ? (
          <span className="text-meta tabular-nums text-muted-foreground">
            {device.width} × {device.height}
          </span>
        ) : null}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="w-56">
        <DropdownMenuItem onSelect={() => pick("desktop")}>
          <span className="flex-1">Whole tab</span>
          {device ? null : <Check className="size-3.5 text-primary" />}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {devices.map((d) => (
          <DropdownMenuItem key={d.id} onSelect={() => pick(d.id)}>
            <span className="flex-1">{d.label}</span>
            <span className="text-meta tabular-nums text-muted-foreground">
              {d.width} × {d.height}
            </span>
            {device?.id === d.id ? <Check className="size-3.5 text-primary" /> : null}
          </DropdownMenuItem>
        ))}
        <DropdownMenuItem onSelect={() => void askSize()}>
          <SlidersHorizontal className="size-3.5" />
          Custom size
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={!device} onSelect={() => device && pick(`${device.height}x${device.width}`)}>
          <RotateCw className="size-3.5" />
          Rotate
        </DropdownMenuItem>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}
