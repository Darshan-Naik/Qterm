import { Check, Palette } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { WithTooltip } from "@/components/ui/tooltip";
import { applyThemeChoice, useThemeChoices, type ThemeChoice } from "@/features/themes";
import { useExclusiveMenu } from "@/hooks/useExclusiveMenu";
import { useMenuTooltipGate } from "@/hooks/useMenuTooltipGate";
import { shortcutLabelFor } from "@/lib/shortcuts";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";

export function SidebarThemeMenu() {
  const { current: currentKey, builtin, extensions } = useThemeChoices();
  const keybindings = useUI((s) => s.keybindings);
  const [open, setOpen] = useExclusiveMenu("sidebar-theme");
  const { suppressTip, suppressTipAfterMenuClose, tipTriggerProps } = useMenuTooltipGate();
  const shortcut = shortcutLabelFor("toggleTheme", keybindings);
  const picked = [...builtin, ...extensions].find((t) => t.key === currentKey);
  const current = picked?.label ?? "System";
  const CurrentIcon = picked?.icon ?? Palette;

  const item = ({ key, label, icon: Icon = Palette }: ThemeChoice) => (
    <DropdownMenuItem key={key} onClick={() => applyThemeChoice(key)}>
      <Icon className="size-3.5 opacity-70" />
      <span className="flex-1 truncate">{label}</span>
      {currentKey === key ? <Check className="size-3.5 opacity-70" /> : null}
    </DropdownMenuItem>
  );

  return (
    <DropdownMenu
      modal={false}
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) suppressTipAfterMenuClose();
      }}
    >
      <WithTooltip
        label={`Theme: ${current} (${shortcut})`}
        side="top"
        disabled={open || suppressTip}
      >
        <DropdownMenuTrigger asChild>
          <Button
            size="icon"
            variant="ghost"
            className={cn(
              "size-7 shrink-0 text-muted-foreground",
              open && "bg-sidebar-accent text-sidebar-foreground"
            )}
            aria-label={`Theme: ${current}`}
            {...tipTriggerProps}
          >
            <CurrentIcon className="size-4" />
          </Button>
        </DropdownMenuTrigger>
      </WithTooltip>
      <DropdownMenuContent
        side="top"
        align="end"
        sideOffset={6}
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        {builtin.map(item)}
        {extensions.length > 0 ? <DropdownMenuSeparator /> : null}
        {extensions.map(item)}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
