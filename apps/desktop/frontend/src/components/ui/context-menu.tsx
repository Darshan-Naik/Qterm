import type { ComponentProps } from "react"
import * as ContextMenuPrimitive from "@radix-ui/react-context-menu"
import { ChevronRight } from "lucide-react"
import { PortalZoom } from "@/lib/portalZoom"
import { cn } from "@/lib/utils"
import { MenuHighlightOverlay } from "./MenuHighlightOverlay"
import {
  MENU_CHEVRON,
  MENU_ITEM,
  MENU_ITEM_DANGER,
  MENU_LABEL,
  MENU_PLACED,
  MENU_POPUP,
  MENU_SEPARATOR,
  MENU_SHORTCUT,
  type MenuTone,
} from "./surfaces"

const PLACED = `${MENU_PLACED} max-h-[var(--radix-context-menu-content-available-height)]`

export const ContextMenu = ContextMenuPrimitive.Root
export const ContextMenuTrigger = ContextMenuPrimitive.Trigger
export const ContextMenuGroup = ContextMenuPrimitive.Group
export const ContextMenuSub = ContextMenuPrimitive.Sub

export function ContextMenuContent({
  className,
  children,
  ...props
}: ComponentProps<typeof ContextMenuPrimitive.Content>) {
  return (
    <ContextMenuPrimitive.Portal>
      <ContextMenuPrimitive.Content collisionPadding={8} className={PLACED} {...props}>
        <PortalZoom className={cn(MENU_POPUP, className)}>
          <MenuHighlightOverlay />
          {children}
        </PortalZoom>
      </ContextMenuPrimitive.Content>
    </ContextMenuPrimitive.Portal>
  )
}

export function ContextMenuSubTrigger({
  className,
  children,
  ...props
}: ComponentProps<typeof ContextMenuPrimitive.SubTrigger>) {
  return (
    <ContextMenuPrimitive.SubTrigger
      className={cn(MENU_ITEM, "data-[state=open]:bg-accent/70", className)}
      {...props}
    >
      <span className="flex min-w-0 flex-1 items-center gap-2">{children}</span>
      <ChevronRight className={MENU_CHEVRON} />
    </ContextMenuPrimitive.SubTrigger>
  )
}

export function ContextMenuSubContent({
  className,
  sideOffset = 4,
  children,
  ...props
}: ComponentProps<typeof ContextMenuPrimitive.SubContent>) {
  return (
    <ContextMenuPrimitive.Portal>
      <ContextMenuPrimitive.SubContent sideOffset={sideOffset} collisionPadding={8} className={PLACED} {...props}>
        <PortalZoom className={cn(MENU_POPUP, className)}>
          <MenuHighlightOverlay />
          {children}
        </PortalZoom>
      </ContextMenuPrimitive.SubContent>
    </ContextMenuPrimitive.Portal>
  )
}

export function ContextMenuItem({
  className,
  shortcut,
  tone = "default",
  children,
  ...props
}: ComponentProps<typeof ContextMenuPrimitive.Item> & { shortcut?: string; tone?: MenuTone }) {
  return (
    <ContextMenuPrimitive.Item
      data-destructive={tone === "danger" || undefined}
      className={cn(MENU_ITEM, tone === "danger" && MENU_ITEM_DANGER, className)}
      {...props}
    >
      <span className="flex min-w-0 flex-1 items-center gap-2">{children}</span>
      {shortcut ? <span className={MENU_SHORTCUT}>{shortcut}</span> : null}
    </ContextMenuPrimitive.Item>
  )
}

export function ContextMenuSeparator({ className, ...props }: ComponentProps<typeof ContextMenuPrimitive.Separator>) {
  return <ContextMenuPrimitive.Separator className={cn(MENU_SEPARATOR, className)} {...props} />
}

export function ContextMenuLabel({ className, ...props }: ComponentProps<typeof ContextMenuPrimitive.Label>) {
  return <ContextMenuPrimitive.Label className={cn(MENU_LABEL, className)} {...props} />
}
