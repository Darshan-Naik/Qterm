import { useEffect, useRef } from "react";
import { useBarPlacement } from "@/components/bar-item";
import { useExclusiveMenu } from "@/hooks/useExclusiveMenu";
import { ExtensionBarButton } from "./ExtensionBarButton";
import { ExtensionPopover } from "./ExtensionPopover";
import { useBarContext, type ExtensionBarEntry } from "./barItems";
import { useClosePopoverSignal } from "./store";

/** A bar button that opens one of the extension's pages beside it. */
export function ExtensionBarPopover({ entry }: { entry: ExtensionBarEntry }) {
  const { item, extension, key } = entry;
  const { side, align } = useBarPlacement();
  const context = useBarContext();
  const [open, setOpen] = useExclusiveMenu(`extension-bar:${key}`);

  // Each signal counts once, not again when the popover next opens.
  const signal = useClosePopoverSignal();
  const seen = useRef(signal.seq);
  useEffect(() => {
    if (signal.seq === seen.current) return;
    seen.current = signal.seq;
    if (signal.key === key || signal.key === `${extension.id}:*`) setOpen(false);
  }, [signal, key, extension.id, setOpen]);

  useEffect(() => {
    const onOpen = (e: Event) => {
      if ((e as CustomEvent<string>).detail === key) setOpen(true);
    };
    window.addEventListener("qterm:open-extension-chip", onOpen);
    return () => window.removeEventListener("qterm:open-extension-chip", onOpen);
  }, [key, setOpen]);

  return (
    <ExtensionPopover
      extensionId={extension.id}
      entry={item.entry ?? ""}
      width={item.width}
      height={item.height}
      open={open}
      onOpenChange={setOpen}
      side={side}
      align={align}
      context={context}
      tooltip={item.title}
      trigger={<ExtensionBarButton entry={entry} active={open} />}
    />
  );
}
