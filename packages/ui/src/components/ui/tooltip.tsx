import { cloneElement, type ComponentProps, type ReactElement, type ReactNode } from "react"
import * as TooltipPrimitive from "@radix-ui/react-tooltip"
import { PortalZoom } from "@/lib/portalZoom"
import { cn } from "@/lib/utils"
import { withKeys } from "./hint"
import { HINT_LOOK } from "./surfaces"

export const TooltipProvider = TooltipPrimitive.Provider
export const Tooltip = TooltipPrimitive.Root
export const TooltipTrigger = TooltipPrimitive.Trigger

/** For a tooltip that holds more than words. Words are a `title`, which HintLayer draws. */
export function TooltipContent({
  className,
  sideOffset = 6,
  children,
  ...props
}: ComponentProps<typeof TooltipPrimitive.Content>) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        sideOffset={sideOffset}
        collisionPadding={8}
        className="motion-tooltip z-[60] bg-transparent p-0 shadow-none outline-none"
        {...props}
      >
        <PortalZoom className={cn("max-w-80 overflow-hidden", HINT_LOOK, className)}>{children}</PortalZoom>
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  )
}

/** Names a control: words become its `title`, anything more a tooltip of its own. */
export function WithTooltip({
  label,
  shortcut,
  side = "bottom",
  children,
  disabled,
  sideOffset,
}: {
  label: ReactNode
  /** Formatted shortcut ("⌘⇧K"), drawn after the label. */
  shortcut?: string
  side?: ComponentProps<typeof TooltipPrimitive.Content>["side"]
  children: ReactElement<{ title?: string }>
  /** Say nothing for now. */
  disabled?: boolean
  sideOffset?: number
}) {
  if (label == null || label === "") return children
  if (typeof label === "string") return cloneElement(children, { title: disabled ? undefined : withKeys(label, shortcut) })
  return (
    <Tooltip open={disabled ? false : undefined}>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side={side} sideOffset={sideOffset}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}
