import { forwardRef, useEffect, useState, type ComponentProps } from "react";
import { toast } from "sonner";
import { WithTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { RunAppExtensionCommand } from "./api";
import { ExtensionBarItemFace } from "./ExtensionBarItemFace";
import { ExtensionPopover } from "./ExtensionPopover";
import { useClosePopoverSignal } from "./store";
import {
  BAR_BUTTON_CLASS,
  BAR_CHIP_CLASS,
  hasLabel,
  TONE_COLOR,
  useBarContext,
  type ShownBarItem,
} from "./barItems";

type TItemButtonProps = ComponentProps<"button"> & { shown: ShownBarItem; active?: boolean };

const ItemButton = forwardRef<HTMLButtonElement, TItemButtonProps>(
  ({ shown, active, className, ...props }, ref) => {
    const tone = shown.runtime?.tone;
    return (
      <button
        ref={ref}
        type="button"
        aria-label={shown.item.title}
        data-extension-item={shown.key}
        className={cn(
          hasLabel(shown.runtime) ? BAR_CHIP_CLASS : BAR_BUTTON_CLASS,
          shown.runtime?.segments?.length && "gap-2",
          active && "bg-accent text-accent-foreground",
          className
        )}
        style={tone ? { color: TONE_COLOR[tone] } : undefined}
        {...props}
      >
        <ExtensionBarItemFace shown={shown} />
      </button>
    );
  }
);
ItemButton.displayName = "ItemButton";

async function runCommand(shown: ShownBarItem) {
  const command = shown.item.command;
  if (!command) return;
  try {
    const res = await RunAppExtensionCommand(shown.extension.id, command, "");
    if (res && res.ok === false) toast.error(res.error || `${shown.item.title} failed`);
  } catch (e) {
    toast.error(String((e as { message?: string })?.message || e || `${shown.item.title} failed`));
  }
}

/** Buttons and chips app extensions add to a bar. Popovers open away from the bar. */
export function ExtensionBarItems({
  items,
  side = "bottom",
  align = "end",
}: {
  items: ShownBarItem[];
  side?: "top" | "bottom";
  align?: "start" | "end";
}) {
  const context = useBarContext();
  const closeSignal = useClosePopoverSignal();
  const [openKey, setOpenKey] = useState<string | null>(null);

  useEffect(() => {
    const key = closeSignal.key;
    if (!key || !openKey) return;
    if (key === openKey || (key.endsWith(":*") && openKey.startsWith(key.slice(0, -1)))) {
      setOpenKey(null);
    }
  }, [closeSignal.seq, closeSignal.key, openKey]);

  useEffect(() => {
    const onOpen = (e: Event) => {
      const key = (e as CustomEvent<string>).detail;
      if (typeof key === "string" && items.some((i) => i.key === key && i.item.entry)) setOpenKey(key);
    };
    window.addEventListener("qterm:open-extension-chip", onOpen);
    return () => window.removeEventListener("qterm:open-extension-chip", onOpen);
  }, [items]);

  return (
    <>
      {items.map((shown) => {
        const { item, extension, key } = shown;
        if (item.entry) {
          const open = openKey === key;
          return (
            <ExtensionPopover
              key={key}
              extensionId={extension.id}
              entry={item.entry}
              width={item.width}
              height={item.height}
              open={open}
              onOpenChange={(next) => setOpenKey(next ? key : null)}
              side={side}
              align={align}
              context={context}
              tooltip={item.title}
              trigger={<ItemButton shown={shown} active={open} />}
            />
          );
        }
        return (
          <WithTooltip key={key} label={item.title} side={side}>
            <ItemButton
              shown={shown}
              disabled={!item.command}
              onClick={() => void runCommand(shown)}
            />
          </WithTooltip>
        );
      })}
    </>
  );
}
