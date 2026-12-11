import type { ReactNode } from "react";
import { PillSelect } from "@/features/settings/ui/PillSelect";
import type { ChatModeOption, ChatModelOption } from "./types";

export function ChatToolbar({
  permissionMode,
  model,
  modes,
  models,
  disabled,
  onPermissionMode,
  onModel,
  trailing,
}: {
  permissionMode?: string;
  model?: string;
  modes: ChatModeOption[];
  models: ChatModelOption[];
  disabled?: boolean;
  onPermissionMode: (mode: string) => void;
  onModel: (model: string) => void;
  trailing?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-border/40 px-3 py-2">
      <label className="flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
        <span className="shrink-0">Mode</span>
        <PillSelect
          className="min-w-[8.5rem]"
          value={permissionMode || "ask"}
          onChange={onPermissionMode}
          options={modes.map((m) => ({ value: m.id, label: m.label }))}
        />
      </label>
      <label className="flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
        <span className="shrink-0">Model</span>
        <PillSelect
          className="min-w-[7.5rem]"
          value={model || ""}
          onChange={onModel}
          options={models.map((m) => ({ value: m.id, label: m.label }))}
        />
      </label>
      {disabled ? <span className="text-[11px] text-muted-foreground">Read-only</span> : null}
      {trailing ? <div className="ml-auto flex shrink-0 items-center gap-1">{trailing}</div> : null}
    </div>
  );
}
