import { Check, Palette } from "lucide-react";
import {
  ContextMenuItem,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
} from "@/components/ui/context-menu";
import { setThemeMode, useUI } from "@/store/ui";
import { THEMES } from "./SidebarThemeMenu";

/** Theme picker as a context-menu submenu. */
export function ThemeContextSubmenu() {
  const theme = useUI((s) => s.theme);
  return (
    <ContextMenuSub>
      <ContextMenuSubTrigger>
        <Palette className="size-3.5 opacity-70" />
        Theme
      </ContextMenuSubTrigger>
      <ContextMenuSubContent className="min-w-[10rem]">
        {THEMES.map(({ id, label, icon: Icon }) => (
          <ContextMenuItem key={id} onClick={() => setThemeMode(id)}>
            <Icon className="size-3.5 opacity-70" />
            {label}
            {theme === id ? <Check className="ml-auto size-3.5 opacity-70" /> : null}
          </ContextMenuItem>
        ))}
      </ContextMenuSubContent>
    </ContextMenuSub>
  );
}
