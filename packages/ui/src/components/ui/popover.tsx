import type { ComponentProps } from "react"
import * as PopoverPrimitive from "@radix-ui/react-popover"
import { PortalZoom } from "@/lib/portalZoom"
import { cn } from "@/lib/utils"
import { useExclusiveFloating, useShouldSuppressCloseFocus } from "./exclusiveFloating"
import { FLOATING, POPOVER_PLACED } from "./surfaces"

export function Popover({
  open,
  onOpenChange,
  children,
  ...props
}: ComponentProps<typeof PopoverPrimitive.Root>) {
  const floating = useExclusiveFloating(open, onOpenChange)
  return (
    <floating.Provider value={floating.ancestors}>
      <floating.IdProvider value={floating.id}>
        <PopoverPrimitive.Root open={floating.open} onOpenChange={floating.onOpenChange} {...props}>
          {children}
        </PopoverPrimitive.Root>
      </floating.IdProvider>
    </floating.Provider>
  )
}

export const PopoverTrigger = PopoverPrimitive.Trigger
export const PopoverClose = PopoverPrimitive.Close
export const PopoverAnchor = PopoverPrimitive.Anchor

export function PopoverContent({
  className,
  align = "end",
  sideOffset = 6,
  onCloseAutoFocus,
  children,
  ...props
}: ComponentProps<typeof PopoverPrimitive.Content>) {
  const suppressCloseFocus = useShouldSuppressCloseFocus()
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        align={align}
        sideOffset={sideOffset}
        collisionPadding={10}
        onCloseAutoFocus={(e) => {
          // Another popover, menu or dialog opened while this one was closing: don't steal its focus.
          if (suppressCloseFocus()) {
            e.preventDefault()
            return
          }
          onCloseAutoFocus?.(e)
        }}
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
