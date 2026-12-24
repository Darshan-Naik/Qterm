import * as ContextMenuPrimitive from "@radix-ui/react-context-menu"
import { ChevronRight } from "lucide-react"
import { PortalZoom } from "@/lib/portalZoom"
import { cn } from "@/lib/utils"
import { MenuHighlightOverlay } from "./MenuHighlightOverlay"

export const ContextMenu = ContextMenuPrimitive.Root
export const ContextMenuTrigger = ContextMenuPrimitive.Trigger
export const ContextMenuGroup = ContextMenuPrimitive.Group
export const ContextMenuSub = ContextMenuPrimitive.Sub

export function ContextMenuContent({
  className,
  children,
  ...props
}: React.ComponentProps<typeof ContextMenuPrimitive.Content>) {
  return (
    <ContextMenuPrimitive.Portal>
      <ContextMenuPrimitive.Content
        collisionPadding={8}
        className="motion-menu z-50 flex max-h-[var(--radix-context-menu-content-available-height)] flex-col bg-transparent p-0 shadow-none outline-none"
        {...props}
      >
        <PortalZoom
          className={cn(
            "relative min-h-0 min-w-[11rem] overflow-y-auto overflow-x-hidden overscroll-contain rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md",
            className
          )}
        >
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
}: React.ComponentProps<typeof ContextMenuPrimitive.SubTrigger>) {
  return (
    <ContextMenuPrimitive.SubTrigger
      className={cn(
        "relative flex cursor-default select-none items-center gap-2 rounded-sm px-2 py-1.5 text-[12.5px] leading-snug outline-none transition-colors duration-100 focus:text-accent-foreground data-[state=open]:bg-accent/70 data-[state=open]:text-accent-foreground",
        className
      )}
      {...props}
    >
      <span className="flex min-w-0 flex-1 items-center gap-2">{children}</span>
      <ChevronRight className="ml-auto size-3.5 shrink-0 opacity-60" />
    </ContextMenuPrimitive.SubTrigger>
  )
}

export function ContextMenuSubContent({
  className,
  sideOffset = 4,
  children,
  ...props
}: React.ComponentProps<typeof ContextMenuPrimitive.SubContent>) {
  return (
    <ContextMenuPrimitive.Portal>
      <ContextMenuPrimitive.SubContent
        sideOffset={sideOffset}
        collisionPadding={8}
        className="motion-menu z-50 flex max-h-[var(--radix-context-menu-content-available-height)] flex-col bg-transparent p-0 shadow-none outline-none"
        {...props}
      >
        <PortalZoom
          className={cn(
            "relative min-h-0 min-w-[11rem] overflow-y-auto overflow-x-hidden overscroll-contain rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md",
            className
          )}
        >
          <MenuHighlightOverlay />
          {children}
        </PortalZoom>
      </ContextMenuPrimitive.SubContent>
    </ContextMenuPrimitive.Portal>
  )
}

export function ContextMenuLabel({ className, ...props }: React.ComponentProps<typeof ContextMenuPrimitive.Label>) {
  return <ContextMenuPrimitive.Label className={cn("px-2 py-1 text-xs text-muted-foreground", className)} {...props} />
}

export function ContextMenuItem({
  className,
  shortcut,
  children,
  ...props
}: React.ComponentProps<typeof ContextMenuPrimitive.Item> & { shortcut?: string }) {
  return (
    <ContextMenuPrimitive.Item
      className={cn(
        "relative flex cursor-default select-none items-center gap-2 rounded-sm px-2 py-1.5 text-[12.5px] leading-snug outline-none transition-colors duration-100 focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50",
        className
      )}
      {...props}
    >
      <span className="flex min-w-0 flex-1 items-center gap-2">{children}</span>
      {shortcut ? (
        <span className="ml-auto shrink-0 pl-3 text-[10.5px] tabular-nums tracking-widest text-muted-foreground">
          {shortcut}
        </span>
      ) : null}
    </ContextMenuPrimitive.Item>
  )
}

export function ContextMenuSeparator({ className, ...props }: React.ComponentProps<typeof ContextMenuPrimitive.Separator>) {
  return <ContextMenuPrimitive.Separator className={cn("-mx-1 my-1 h-px bg-border", className)} {...props} />
}
