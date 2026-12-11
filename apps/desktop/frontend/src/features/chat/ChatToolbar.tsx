import type { ReactNode } from "react";
import { MessagesSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { PillSelect } from "@/features/settings/ui/PillSelect";
import { ChatContextMeter } from "./ChatContextMeter";
import type { ChatModeOption, ChatModelOption } from "./types";

export function ChatToolbar({
  permissionMode,
  model,
  modes,
  models,
  disabled,
  contextUsed,
  contextMax,
  sideOpen,
  onPermissionMode,
  onModel,
  onToggleSide,
  trailing,
}: {
  permissionMode?: string;
  model?: string;
  modes: ChatModeOption[];
  models: ChatModelOption[];
  disabled?: boolean;
  contextUsed?: number;
  contextMax?: number;
  sideOpen?: boolean;
  onPermissionMode: (mode: string) => void;
  onModel: (model: string) => void;
  onToggleSide?: () => void;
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
      <ChatContextMeter used={contextUsed} max={contextMax} />
      {disabled ? <span className="text-[11px] text-muted-foreground">Read-only</span> : null}
      <div className="ml-auto flex shrink-0 items-center gap-1">
        {onToggleSide ? (
          <WithTooltip label={sideOpen ? "Close side chat" : "Open side chat"}>
            <Button
              type="button"
              size="icon"
              variant={sideOpen ? "secondary" : "ghost"}
              className="size-7 text-muted-foreground"
              onClick={onToggleSide}
            >
              <MessagesSquare className="size-3.5" />
            </Button>
          </WithTooltip>
        ) : null}
        {trailing}
      </div>
    </div>
  );
}
