import type { ComponentProps } from "react"
import * as PopoverPrimitive from "@radix-ui/react-popover"
import { PortalZoom } from "@/lib/portalZoom"
import { cn } from "@/lib/utils"
import { FLOATING, POPOVER_PLACED } from "./surfaces"

export const Popover = PopoverPrimitive.Root
export const PopoverTrigger = PopoverPrimitive.Trigger
export const PopoverAnchor = PopoverPrimitive.Anchor

export function PopoverContent({
  className,
  align = "end",
  sideOffset = 6,
  children,
  ...props
}: ComponentProps<typeof PopoverPrimitive.Content>) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        align={align}
        sideOffset={sideOffset}
        collisionPadding={10}
        className={`${POPOVER_PLACED} max-h-[var(--radix-popover-content-available-height)]`}
        {...props}
      >
        <PortalZoom className={cn("min-h-0 w-[26rem] max-h-[min(70vh,34rem)] overflow-hidden text-xs", FLOATING, className)}>
          {children}
        </PortalZoom>
      </PopoverPrimitive.Content>
    </PopoverPrimitive.Portal>
  )
}
