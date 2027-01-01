import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from "react"
import * as DialogPrimitive from "@radix-ui/react-dialog"
import { X } from "lucide-react"
import { usePresence } from "motion/react"
import { PortalZoom } from "@/lib/portalZoom"
import { cn } from "@/lib/utils"
import { DialogGuardContext, useDialogGuard } from "./dialogGuard"
import { dismissAllFloating } from "./exclusiveFloating"
import { IconButton } from "./icon-button"

export const DialogTrigger = DialogPrimitive.Trigger
export const DialogClose = DialogPrimitive.Close

type Closing = {
  open: boolean
  /** The box is on the page, or it is off it and done closing. */
  shown: (now: boolean) => void
}
const ClosingContext = createContext<Closing>({ open: true, shown: () => {} })

/** What the box holds, which says when it comes and goes. */
function DialogBox({ shown, children }: { shown: Closing["shown"]; children: ReactNode }) {
  useEffect(() => {
    shown(true)
    return () => shown(false)
  }, [shown])
  return children
}

/**
 * One that is taken off the page instead of closed (`{open ? <TheDialog /> : null}`)
 * goes without a fade, unless an `AnimatePresence` around it holds it until it has
 * closed.
 */
export function Dialog({
  open,
  defaultOpen = false,
  onOpenChange,
  dirty = false,
  ...props
}: ComponentProps<typeof DialogPrimitive.Root> & {
  /** There is something to lose that isn't in a text field. */
  dirty?: boolean
}) {
  const [own, setOwn] = useState(defaultOpen)
  const [present, leave] = usePresence()
  const isOpen = (open ?? own) && present
  const setOpen = (next: boolean) => {
    if (open === undefined) setOwn(next)
    onOpenChange?.(next)
  }
  const guard = useDialogGuard({ dirty, close: () => setOpen(false) })
  useEffect(() => {
    if (isOpen) {
      // Popovers and menus sit at z-[60] above z-50 dialogs: dismiss any open
      // surface when a dialog opens so it never lingers over the modal.
      dismissAllFloating(true)
    } else {
      guard.reset()
    }
  }, [isOpen, guard])

  const onPage = useRef(false)
  const gone = useRef(leave)
  gone.current = present ? null : leave
  const shown = useCallback((now: boolean) => {
    onPage.current = now
    if (!now) gone.current?.()
  }, [])
  const closing = useMemo(() => ({ open: isOpen, shown }), [isOpen, shown])
  // Closed already as what is around it goes: nothing to wait for.
  useEffect(() => {
    if (!present && !onPage.current) leave?.()
  }, [present, leave])

  return (
    <DialogGuardContext.Provider value={guard}>
      <ClosingContext.Provider value={closing}>
        <DialogPrimitive.Root open={isOpen} onOpenChange={setOpen} {...props} />
      </ClosingContext.Provider>
    </DialogGuardContext.Provider>
  )
}

export function DialogOverlay({ className, ...props }: ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      className={cn("motion-dialog-overlay fixed inset-0 z-50 bg-scrim backdrop-blur-sm", className)}
      {...props}
    />
  )
}

/**
 * A dialog's box: DialogHeader, DialogBody and DialogFooter, one under the
 * other, and only the body scrolls. With a form, give the form `contents`.
 * Escape and a click outside ask first when something was typed. As it closes it
 * keeps what it last held, and takes no more keys or clicks.
 */
export function DialogContent({
  className,
  children,
  position = "center",
  showClose = true,
  guarded = position === "center",
  size = "md",
  onEscapeKeyDown,
  onPointerDownOutside,
  ...props
}: ComponentProps<typeof DialogPrimitive.Content> & {
  /** `top` is where a palette opens. */
  position?: "center" | "top"
  /** The close button at the top right. */
  showClose?: boolean
  /** Ask before typed text goes. */
  guarded?: boolean
  /** How wide it may get: 24, 28, 32, 42 or 48rem. */
  size?: "xs" | "sm" | "md" | "lg" | "xl"
}) {
  const guard = useContext(DialogGuardContext)
  const box = useRef<HTMLDivElement>(null)
  const holds = () => guarded && !!guard?.holds(box.current)
  const { open, shown } = useContext(ClosingContext)
  const held = useRef<ReactNode>(null)
  if (open) held.current = children

  return (
    <DialogPrimitive.Portal>
      <DialogOverlay />
      <DialogPrimitive.Content
        ref={box}
        inert={!open}
        className={cn(
          "motion-dialog-content fixed z-50 flex w-[calc(100%-2rem)] flex-col bg-transparent p-0 shadow-none outline-none",
          size === "xs" && "max-w-sm",
          size === "sm" && "max-w-md",
          size === "md" && "max-w-lg",
          size === "lg" && "max-w-2xl",
          size === "xl" && "max-w-3xl",
          position === "center" && "inset-0 m-auto h-fit max-h-[min(85vh,calc(100%-2rem))]",
          position === "top" &&
            "inset-x-0 top-[max(5.5rem,20vh)] mx-auto max-h-[calc(100vh-max(5.5rem,20vh)-20vh)]"
        )}
        onEscapeKeyDown={(e) => {
          onEscapeKeyDown?.(e)
          if (e.defaultPrevented) return
          // A menu open in a field closes first; it sees the key after this does.
          const inMenu = (e.target as Element | null)?.closest?.("[data-keep-escape]")
          if (inMenu || holds()) e.preventDefault()
        }}
        onPointerDownOutside={(e) => {
          onPointerDownOutside?.(e)
          if (e.defaultPrevented) return
          // A toast over the dialog isn't outside of it.
          const onToast = (e.target as Element | null)?.closest?.("[data-sonner-toaster]")
          if (onToast || holds()) e.preventDefault()
        }}
        {...(guarded ? guard?.watch : undefined)}
        {...props}
      >
        <PortalZoom
          className={cn(
            "relative mx-auto flex min-h-0 w-full flex-auto flex-col overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-dialog",
            className
          )}
        >
          <DialogBox shown={shown}>{held.current}</DialogBox>
          {showClose ? (
            <DialogPrimitive.Close asChild>
              <IconButton label="Close (Esc)" size="md" className="absolute right-3 top-3">
                <X />
              </IconButton>
            </DialogPrimitive.Close>
          ) : null}
        </PortalZoom>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  )
}

export function DialogHeader({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("flex shrink-0 flex-col gap-1 border-b border-border/60 px-5 py-4 pr-12 text-left", className)}
      {...props}
    />
  )
}

export function DialogBody({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("min-h-0 flex-auto overflow-y-auto px-5 py-4", className)} {...props} />
}

/**
 * Under the body, never scrolled away with it: Cancel as `ghost` `sm`, then the
 * one filled `sm` action on the right. Anything else leads, with `mr-auto`.
 */
export function DialogFooter({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("flex shrink-0 items-center justify-end gap-2 border-t border-border/60 px-5 py-3", className)}
      {...props}
    />
  )
}

export function DialogTitle({ className, ...props }: ComponentProps<typeof DialogPrimitive.Title>) {
  return <DialogPrimitive.Title className={cn("text-base font-semibold text-foreground", className)} {...props} />
}

export function DialogDescription({ className, ...props }: ComponentProps<typeof DialogPrimitive.Description>) {
  return <DialogPrimitive.Description className={cn("text-xs text-muted-foreground", className)} {...props} />
}
