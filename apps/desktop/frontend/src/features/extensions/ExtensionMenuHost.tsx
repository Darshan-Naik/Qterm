import { useMemo } from "react";
import { createPortal } from "react-dom";
import { Check } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { viewportRect } from "@/lib/viewportRect";
import { ExtensionBoundary } from "./ExtensionBoundary";
import { ExtensionIcon } from "./ExtensionIcon";
import { closeExtensionMenu, useExtensionOverlays, type OpenExtensionMenu } from "./overlays";

/** Where the menu hangs: its bar item, the point it was asked for at, else the middle of the window. */
function placeOf(menu: OpenExtensionMenu): { box: React.CSSProperties; align: "start" | "center" | "end" } {
  const item = menu.anchor
    ? document.querySelector<HTMLElement>(`[data-extension-item="${CSS.escape(menu.anchor)}"]`)
    : null;
  if (item) {
    const { left, top, width, height } = viewportRect(item);
    return { box: { left, top, width, height }, align: "end" };
  }
  if (menu.at) return { box: { left: menu.at.x, top: menu.at.y }, align: "start" };
  return { box: { left: window.innerWidth / 2, top: window.innerHeight * 0.2 }, align: "center" };
}

function ExtensionMenu({ menu }: { menu: OpenExtensionMenu }) {
  const { box, align } = useMemo(() => placeOf(menu), [menu]);
  return (
    <DropdownMenu open onOpenChange={(open) => !open && closeExtensionMenu(null)}>
      {/* On the body: the app's zoom would move it off the point. */}
      {createPortal(
        <DropdownMenuTrigger asChild>
          <span aria-hidden className="pointer-events-none fixed" style={box} />
        </DropdownMenuTrigger>,
        document.body,
      )}
      <DropdownMenuContent
        align={align}
        sideOffset={menu.at ? 0 : 4}
        className="w-56"
        data-extension-menu={menu.extensionId}
      >
        {menu.title ? <DropdownMenuLabel>{menu.title}</DropdownMenuLabel> : null}
        {menu.items.map((item, i) =>
          item.separator ? (
            <DropdownMenuSeparator key={i} />
          ) : (
            <DropdownMenuItem
              key={item.id}
              disabled={item.disabled}
              className={cn(item.destructive && "text-destructive focus:text-destructive")}
              onSelect={() => closeExtensionMenu(item.id)}
            >
              {item.icon ? (
                <ExtensionIcon extensionId={menu.extensionId} icon={item.icon} className="size-3.5" />
              ) : null}
              <span className="min-w-0 flex-1 truncate">{item.label}</span>
              {item.detail ? <span className="text-[11px] text-muted-foreground">{item.detail}</span> : null}
              {item.checked ? <Check className="size-3.5 shrink-0 text-primary" /> : null}
            </DropdownMenuItem>
          ),
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** A menu an extension asked for, drawn by the app. Mounted once, in the main window. */
export function ExtensionMenuHost() {
  const { menu } = useExtensionOverlays();
  if (!menu) return null;
  return (
    <ExtensionBoundary
      key={menu.requestId}
      extensionId={menu.extensionId}
      silent
      onError={() => closeExtensionMenu(null)}
    >
      <ExtensionMenu menu={menu} />
    </ExtensionBoundary>
  );
}
