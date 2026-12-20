import { Check, Monitor, Palette } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { WithTooltip } from "@/components/ui/tooltip";
import { useExclusiveMenu } from "@/hooks/useExclusiveMenu";
import { useMenuTooltipGate } from "@/hooks/useMenuTooltipGate";
import { shortcutLabelFor } from "@/lib/shortcuts";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import { applyThemeChoice, BUILTIN_THEMES, useThemeChoices } from "@/features/extensions/themeChoices";

export function SidebarThemeMenu() {
  const { current: theme, extensions } = useThemeChoices();
  const keybindings = useUI((s) => s.keybindings);
  const [open, setOpen] = useExclusiveMenu("sidebar-theme");
  const { suppressTip, suppressTipAfterMenuClose, tipTriggerProps } = useMenuTooltipGate();
  const shortcut = shortcutLabelFor("toggleTheme", keybindings);
  const builtIn = BUILTIN_THEMES.find((t) => t.id === theme);
  const fromExtension = extensions.find((t) => t.key === theme);
  const current = builtIn?.label ?? fromExtension?.label ?? "System";
  const CurrentIcon = builtIn?.icon ?? (fromExtension ? Palette : Monitor);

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
        {BUILTIN_THEMES.map(({ id, label, icon: Icon }) => (
          <DropdownMenuItem key={id} onClick={() => applyThemeChoice(id)}>
            <Icon className="size-3.5 opacity-70" />
            {label}
            {theme === id ? <Check className="ml-auto size-3.5 opacity-70" /> : null}
          </DropdownMenuItem>
        ))}
        {extensions.length ? <DropdownMenuSeparator /> : null}
        {extensions.map(({ key, label }) => (
          <DropdownMenuItem key={key} onClick={() => applyThemeChoice(key)}>
            <Palette className="size-3.5 opacity-70" />
            {label}
            {theme === key ? <Check className="ml-auto size-3.5 opacity-70" /> : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
