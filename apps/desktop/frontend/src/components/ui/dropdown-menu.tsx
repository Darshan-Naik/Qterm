import * as DropdownMenuPrimitive from "@radix-ui/react-dropdown-menu"
import { ChevronRight } from "lucide-react"
import { PortalZoom } from "@/lib/portalZoom"
import { cn } from "@/lib/utils"
import { MenuHighlightOverlay } from "./MenuHighlightOverlay"

// A menu keeps to the room there is on its side and scrolls inside it: one that
// grows while open (a list that loads) would reach past the window, and
// focusing a field in it would scroll the whole app.

export const DropdownMenu = DropdownMenuPrimitive.Root
export const DropdownMenuTrigger = DropdownMenuPrimitive.Trigger
export const DropdownMenuGroup = DropdownMenuPrimitive.Group
export const DropdownMenuSub = DropdownMenuPrimitive.Sub

export function DropdownMenuContent({
  className,
  sideOffset = 6,
  children,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Content>) {
  return (
    <DropdownMenuPrimitive.Portal>
      <DropdownMenuPrimitive.Content
        sideOffset={sideOffset}
        collisionPadding={8}
        className="motion-menu z-50 flex max-h-[var(--radix-dropdown-menu-content-available-height)] flex-col bg-transparent p-0 shadow-none outline-none"
        {...props}
      >
        <PortalZoom
          className={cn(
            "relative min-h-0 min-w-[10rem] overflow-y-auto overflow-x-hidden overscroll-contain rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md",
            className
          )}
        >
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
}: React.ComponentProps<typeof DropdownMenuPrimitive.SubTrigger>) {
  return (
    <DropdownMenuPrimitive.SubTrigger
      className={cn(
        "relative flex cursor-default select-none items-center gap-2 rounded-sm px-2 py-1.5 text-[12.5px] leading-snug outline-none transition-colors duration-100 focus:text-accent-foreground data-[state=open]:bg-accent/70 data-[state=open]:text-accent-foreground",
        className
      )}
      {...props}
    >
      <span className="flex min-w-0 flex-1 items-center gap-2">{children}</span>
      <ChevronRight className="ml-auto size-3.5 shrink-0 opacity-60" />
    </DropdownMenuPrimitive.SubTrigger>
  )
}

export function DropdownMenuSubContent({
  className,
  sideOffset = 4,
  children,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.SubContent>) {
  return (
    <DropdownMenuPrimitive.Portal>
      <DropdownMenuPrimitive.SubContent
        sideOffset={sideOffset}
        collisionPadding={8}
        className="motion-menu z-50 flex max-h-[var(--radix-dropdown-menu-content-available-height)] flex-col bg-transparent p-0 shadow-none outline-none"
        {...props}
      >
        <PortalZoom
          className={cn(
            "relative min-h-0 min-w-[10rem] overflow-y-auto overflow-x-hidden overscroll-contain rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md",
            className
          )}
        >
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
  children,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Item> & { shortcut?: string }) {
  return (
    <DropdownMenuPrimitive.Item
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
    </DropdownMenuPrimitive.Item>
  )
}

export function DropdownMenuSeparator({ className, ...props }: React.ComponentProps<typeof DropdownMenuPrimitive.Separator>) {
  return <DropdownMenuPrimitive.Separator className={cn("-mx-1 my-1 h-px bg-border", className)} {...props} />
}

export function DropdownMenuLabel({ className, ...props }: React.ComponentProps<typeof DropdownMenuPrimitive.Label>) {
  return <DropdownMenuPrimitive.Label className={cn("px-2 py-1 text-xs text-muted-foreground", className)} {...props} />
}
