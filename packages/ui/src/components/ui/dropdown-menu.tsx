import type { ComponentProps } from "react"
import * as DropdownMenuPrimitive from "@radix-ui/react-dropdown-menu"
import { ChevronRight } from "lucide-react"
import { PortalZoom } from "@/lib/portalZoom"
import { cn } from "@/lib/utils"
import { useExclusiveFloating, useShouldSuppressCloseFocus } from "./exclusiveFloating"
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

// A menu keeps to the room there is on its side and scrolls inside it: one that
// grows while open (a list that loads) would reach past the window, and
// focusing a field in it would scroll the whole app.
const PLACED = `${MENU_PLACED} max-h-[var(--radix-dropdown-menu-content-available-height)]`

export { DropdownMenuSearch } from "./menu-search"

/** Opening any dropdown closes every other open dropdown or popover. */
export function DropdownMenu({
  open,
  onOpenChange,
  children,
  ...props
}: ComponentProps<typeof DropdownMenuPrimitive.Root>) {
  const floating = useExclusiveFloating(open, onOpenChange)
  return (
    <floating.Provider value={floating.ancestors}>
      <floating.IdProvider value={floating.id}>
        <DropdownMenuPrimitive.Root open={floating.open} onOpenChange={floating.onOpenChange} {...props}>
          {children}
        </DropdownMenuPrimitive.Root>
      </floating.IdProvider>
    </floating.Provider>
  )
}

export const DropdownMenuTrigger = DropdownMenuPrimitive.Trigger
export const DropdownMenuGroup = DropdownMenuPrimitive.Group
export const DropdownMenuSub = DropdownMenuPrimitive.Sub

export function DropdownMenuContent({
  className,
  sideOffset = 6,
  onCloseAutoFocus,
  children,
  ...props
}: ComponentProps<typeof DropdownMenuPrimitive.Content>) {
  const suppressCloseFocus = useShouldSuppressCloseFocus()
  return (
    <DropdownMenuPrimitive.Portal>
      <DropdownMenuPrimitive.Content
        sideOffset={sideOffset}
        collisionPadding={8}
        onCloseAutoFocus={(e) => {
          if (suppressCloseFocus()) {
            e.preventDefault()
            return
          }
          onCloseAutoFocus?.(e)
        }}
        className={PLACED}
        {...props}
      >
        <PortalZoom className={cn(MENU_POPUP, className)}>
          <MenuHighlightOverlay />
          {children}
        </PortalZoom>
      </DropdownMenuPrimitive.Content>
    </DropdownMenuPrimitive.Portal>
  )
}

export function DropdownMenuSubTrigger({
  className,
  children,
  ...props
}: ComponentProps<typeof DropdownMenuPrimitive.SubTrigger>) {
  return (
    <DropdownMenuPrimitive.SubTrigger
      className={cn(MENU_ITEM, "data-[state=open]:bg-accent/70", className)}
      {...props}
    >
      <span className="flex min-w-0 flex-1 items-center gap-2">{children}</span>
      <ChevronRight className={MENU_CHEVRON} />
    </DropdownMenuPrimitive.SubTrigger>
  )
}

export function DropdownMenuSubContent({
  className,
  sideOffset = 4,
  children,
  ...props
}: ComponentProps<typeof DropdownMenuPrimitive.SubContent>) {
  return (
    <DropdownMenuPrimitive.Portal>
      <DropdownMenuPrimitive.SubContent sideOffset={sideOffset} collisionPadding={8} className={PLACED} {...props}>
        <PortalZoom className={cn(MENU_POPUP, className)}>
          <MenuHighlightOverlay />
          {children}
        </PortalZoom>
      </DropdownMenuPrimitive.SubContent>
    </DropdownMenuPrimitive.Portal>
  )
}

export function DropdownMenuItem({
  className,
  shortcut,
  tone = "default",
  children,
  ...props
}: ComponentProps<typeof DropdownMenuPrimitive.Item> & { shortcut?: string; tone?: MenuTone }) {
  return (
    <DropdownMenuPrimitive.Item
      data-destructive={tone === "danger" || undefined}
      className={cn(MENU_ITEM, tone === "danger" && MENU_ITEM_DANGER, className)}
      {...props}
    >
      <span className="flex min-w-0 flex-1 items-center gap-2">{children}</span>
      {shortcut ? <span className={MENU_SHORTCUT}>{shortcut}</span> : null}
    </DropdownMenuPrimitive.Item>
  )
}

export function DropdownMenuSeparator({ className, ...props }: ComponentProps<typeof DropdownMenuPrimitive.Separator>) {
  return <DropdownMenuPrimitive.Separator className={cn(MENU_SEPARATOR, className)} {...props} />
}

export function DropdownMenuLabel({ className, ...props }: ComponentProps<typeof DropdownMenuPrimitive.Label>) {
  return <DropdownMenuPrimitive.Label className={cn(MENU_LABEL, className)} {...props} />
}
