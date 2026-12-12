import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { isUnbound } from "@/lib/sessions";
import { useUI } from "@/store/ui";
import { ExtensionPopover, useAppExtensions } from "@/features/extensions";
import { useBarRuntime, useClosePopoverSignal } from "@/features/extensions/store";
import type { ExtensionBarItem, ExtensionBottomBarItem, ExtensionInfo } from "@/features/extensions/types";

type Chip = {
  key: string;
  extension: ExtensionInfo;
  item: ExtensionBarItem | ExtensionBottomBarItem;
  label: string;
  visible: boolean;
  tone?: string;
  align: "left" | "right";
};

function toneClass(tone?: string) {
  if (tone === "warning" || tone === "warn") return "text-amber-600 dark:text-amber-400";
  if (tone === "error" || tone === "critical") return "text-destructive";
  if (tone === "ok" || tone === "success") return "text-emerald-600 dark:text-emerald-400";
  return "text-muted-foreground";
}

/** Status / activity strip: extension chips live here (not a second sidebar). */
export function WorkspaceBottomBar() {
  const extensions = useAppExtensions();
  const runtime = useBarRuntime();
  const closeSignal = useClosePopoverSignal();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const focusedSessionId = useUI((s) => s.focusedSessionId);
  const sessions = useUI((s) => s.sessions);
  const projects = useUI((s) => s.projects);
  const session = sessions.find((s) => s.id === focusedSessionId);
  const project =
    session && !isUnbound(session.projectId)
      ? projects.find((p) => p.id === session.projectId)
      : undefined;

  const chips = useMemo(() => {
    const out: Chip[] = [];
    for (const ext of extensions) {
      if (!ext.enabled) continue;
      for (const item of ext.contributes?.bottomBar || []) {
        const key = `${ext.id}:bottom:${item.id}`;
        const rt = runtime[`${ext.id}:${item.id}`] || runtime[key];
        const visible = rt?.visible !== undefined ? rt.visible : !item.hidden;
        out.push({
          key,
          extension: ext,
          item,
          label: rt?.label || item.title,
          visible,
          tone: rt?.tone,
          align: item.align === "right" ? "right" : "left",
        });
      }
      for (const item of ext.contributes?.titleBar || []) {
        const key = `${ext.id}:${item.id}`;
        const rt = runtime[key];
        const visible = rt?.visible !== undefined ? rt.visible : !item.hidden;
        out.push({
          key,
          extension: ext,
          item,
          label: rt?.label || item.title,
          visible,
          tone: rt?.tone,
          align: "right",
        });
      }
    }
    out.sort((a, b) => (a.item.order || 0) - (b.item.order || 0));
    return out.filter((c) => c.visible);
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

  if (chips.length === 0) return null;

  const left = chips.filter((c) => c.align === "left");
  const right = chips.filter((c) => c.align === "right");
  const context = {
    sessionId: focusedSessionId,
    projectId: project?.id,
    projectPath: project?.path,
    cwd: session?.cwd,
  };

  const renderChip = (chip: Chip) => {
    const { item, extension } = chip;
    if (!item.entry) {
      return (
        <span
          key={chip.key}
          className={cn(
            "inline-flex max-w-[12rem] truncate rounded px-1.5 py-0.5 text-[11px] font-medium",
            toneClass(chip.tone)
          )}
          title={item.title}
        >
          {chip.label}
        </span>
      );
    }
    const button = (
      <button
        type="button"
        className={cn(
          "max-w-[12rem] truncate rounded px-1.5 py-0.5 text-[11px] font-medium transition-colors",
          "hover:bg-secondary/70",
          toneClass(chip.tone)
        )}
        title={item.title}
      >
        {chip.label}
      </button>
    );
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
  };

  return (
    <footer className="flex h-7 shrink-0 items-center gap-1 border-t border-border/60 bg-titlebar px-2 titlebar-no-drag">
      <div className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
        {left.map(renderChip)}
      </div>
      <div className="flex shrink-0 items-center gap-1">{right.map(renderChip)}</div>
    </footer>
  );
}
