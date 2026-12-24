import { Check, Coffee } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { BarMenuTrigger, useBarPlacement } from "@/components/bar-item";
import { WithTooltip } from "@/components/ui/tooltip";
import { useExclusiveMenu } from "@/hooks/useExclusiveMenu";
import { useMenuTooltipGate } from "@/hooks/useMenuTooltipGate";
import { useShortcutLabel } from "@/hooks/useShortcutLabel";
import { cn } from "@/lib/utils";
import {
  KEEP_AWAKE_OPTIONS,
  keepAwakeStateLabel,
  refreshKeepAwake,
  setKeepAwakeLid,
  setKeepAwakeMode,
  useKeepAwake,
} from "./keepAwakeStore";

/**
 * How this Mac is kept awake. The cup is lit only while the machine is
 * actually held, so a glance says whether closing the lid would stop anything.
 */
export function KeepAwakeButton() {
  const status = useKeepAwake();
  const [open, setOpen] = useExclusiveMenu("titlebar-keep-awake");
  const { suppressTip, suppressTipAfterMenuClose, tipTriggerProps } = useMenuTooltipGate();
  const shortcut = useShortcutLabel("keepAwake");
  const stateLabel = keepAwakeStateLabel(status);
  const { side, align } = useBarPlacement();

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) refreshKeepAwake();
    else suppressTipAfterMenuClose();
  };

  return (
    <DropdownMenu
      modal={false}
      open={open}
      onOpenChange={onOpenChange}
    >
      <WithTooltip label={`Keep awake: ${stateLabel}`} shortcut={shortcut} side={side} disabled={open || suppressTip}>
        <BarMenuTrigger open={open} onOpenChange={onOpenChange} asChild>
          <Button
            size="icon"
            variant="ghost"
            aria-label={`Keep awake, ${stateLabel}`}
            className={cn(
              "size-7 shrink-0 rounded-md titlebar-no-drag",
              status.active
                ? "text-[var(--color-status-waiting)] hover:text-[var(--color-status-waiting)]"
                : status.mode === "off"
                  ? "text-muted-foreground"
                  : "text-foreground/80",
              open && "bg-accent"
            )}
            {...tipTriggerProps}
          >
            <Coffee className="size-3.5" />
          </Button>
        </BarMenuTrigger>
      </WithTooltip>
      <DropdownMenuContent side={side} align={align} className="w-64" onCloseAutoFocus={(e) => e.preventDefault()}>
        <DropdownMenuLabel className="flex items-center justify-between gap-3 text-[12px] font-medium text-foreground">
          <span>Keep awake</span>
          <span className="font-normal text-muted-foreground">{stateLabel}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {KEEP_AWAKE_OPTIONS.map((option) => (
          <DropdownMenuItem
            key={option.value}
            className="items-start py-1.5"
            onSelect={() => {
              if (option.value !== status.mode) void setKeepAwakeMode(option.value);
            }}
          >
            <Check
              aria-hidden
              className={cn("mt-0.5 size-3.5 shrink-0", option.value !== status.mode && "invisible")}
            />
            <span className="flex flex-col leading-tight">
              <span>{option.label}</span>
              <span className="text-[11px] text-muted-foreground">{option.description}</span>
            </span>
          </DropdownMenuItem>
        ))}
        {status.lidSupported ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="items-start py-1.5"
              disabled={!status.lidAvailable}
              onSelect={(e) => {
                e.preventDefault();
                void setKeepAwakeLid(!status.lid);
              }}
            >
              <Check
                aria-hidden
                className={cn("mt-0.5 size-3.5 shrink-0", !(status.lid && status.lidAvailable) && "invisible")}
              />
              <span className="flex flex-col leading-tight">
                <span>Stay awake with the lid closed</span>
                {!status.lidAvailable ? (
                  <span className="text-[11px] text-muted-foreground">Allow it in Settings, Permissions</span>
                ) : null}
              </span>
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
