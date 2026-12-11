import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { ExtensionPopover } from "./ExtensionPopover";
import {
  useAppExtensions,
  useBarRuntime,
  useClosePopoverSignal,
} from "./store";
import type { ExtensionBarItem, ExtensionInfo } from "./types";

type Chip = {
  key: string;
  extension: ExtensionInfo;
  item: ExtensionBarItem;
  label: string;
  visible: boolean;
  tone?: string;
};

function toneClass(tone?: string) {
  if (tone === "warning" || tone === "warn") return "text-amber-600 dark:text-amber-400";
  if (tone === "error" || tone === "critical") return "text-destructive";
  if (tone === "ok" || tone === "success") return "text-emerald-600 dark:text-emerald-400";
  return "text-muted-foreground";
}

export function ExtensionBarItems({
  className,
  context,
}: {
  className?: string;
  context?: Record<string, unknown>;
}) {
  const extensions = useAppExtensions();
  const runtime = useBarRuntime();
  const closeSignal = useClosePopoverSignal();
  const [openKey, setOpenKey] = useState<string | null>(null);

  const chips = useMemo(() => {
    const out: Chip[] = [];
    for (const ext of extensions) {
      if (!ext.enabled) continue;
      const items = ext.contributes?.titleBar || [];
      for (const item of items) {
        const key = `${ext.id}:${item.id}`;
        const rt = runtime[key];
        const visible =
          rt?.visible !== undefined ? rt.visible : !item.hidden;
        out.push({
          key,
          extension: ext,
          item,
          label: rt?.label || item.title,
          visible,
          tone: rt?.tone,
        });
      }
    }
    out.sort((a, b) => (a.item.order || 0) - (b.item.order || 0));
    return out;
  }, [extensions, runtime]);

  useEffect(() => {
    if (!closeSignal.key || !openKey) return;
    if (closeSignal.key === openKey || closeSignal.key.endsWith(":*")) {
      const [extId] = closeSignal.key.split(":");
      if (closeSignal.key.endsWith(":*") && openKey.startsWith(`${extId}:`)) {
        setOpenKey(null);
      } else if (closeSignal.key === openKey) {
        setOpenKey(null);
      }
    }
  }, [closeSignal.seq, closeSignal.key, openKey]);

  useEffect(() => {
    const onOpen = (e: Event) => {
      const key = (e as CustomEvent<string>).detail;
      if (typeof key === "string" && key.includes(":")) setOpenKey(key);
    };
    window.addEventListener("qterm:open-extension-chip", onOpen);
    return () => window.removeEventListener("qterm:open-extension-chip", onOpen);
  }, []);

  const visible = chips.filter((c) => c.visible);
  if (visible.length === 0) return null;

  return (
    <div className={cn("flex items-center gap-1 titlebar-no-drag", className)}>
      {visible.map((chip) => {
        const { item, extension } = chip;
        const button = (
          <button
            type="button"
            className={cn(
              "max-w-[10rem] truncate rounded-md px-1.5 py-0.5 text-[11.5px] font-medium transition-colors",
              "hover:bg-secondary/70",
              toneClass(chip.tone),
            )}
            title={item.title}
          >
            {chip.label}
          </button>
        );

        if (!item.entry) {
          return (
            <span key={chip.key} className="inline-flex">
              {button}
            </span>
          );
        }

        return (
          <ExtensionPopover
            key={chip.key}
            extensionId={extension.id}
            entry={item.entry}
            title={item.title}
            width={item.width || 320}
            height={item.height || 140}
            open={openKey === chip.key}
            onOpenChange={(next) => setOpenKey(next ? chip.key : null)}
            trigger={button}
            context={context}
          />
        );
      })}
    </div>
  );
}
