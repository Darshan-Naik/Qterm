import * as DialogPrimitive from "@radix-ui/react-dialog"
import { X } from "lucide-react"
import { PortalZoom } from "@/lib/portalZoom"
import { cn } from "@/lib/utils"

export const Dialog = DialogPrimitive.Root
export const DialogTrigger = DialogPrimitive.Trigger
export const DialogClose = DialogPrimitive.Close

export function DialogOverlay({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      className={cn("motion-dialog-overlay fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px]", className)}
      {...props}
    />
  );
}

export function DialogContent({
  className,
  children,
  position = "center",
  showClose = true,
  size = "md",
  onEscapeKeyDown,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  /** `top` = Spotlight-style (command / quick open). */
  position?: "center" | "top";
  /** Hide the default top-right close control. */
  showClose?: boolean;
  /** Content max width. */
  size?: "md" | "lg" | "xl";
}) {
  return (
    <DialogPrimitive.Portal>
      <DialogOverlay
        className={cn(
          position === "center" && "motion-dialog-overlay",
          position === "top"
            ? "bg-background/40 backdrop-blur-md supports-[backdrop-filter]:bg-background/25"
            : undefined
        )}
      />
      <DialogPrimitive.Content
        className={cn(
          "fixed z-50 w-[calc(100%-2rem)] bg-transparent p-0 shadow-none outline-none",
          size === "md" && "max-w-lg",
          size === "lg" && "max-w-2xl",
          size === "xl" && "max-w-3xl",
          position === "center" &&
            "motion-dialog-content inset-0 m-auto h-fit max-h-[calc(100%-2rem)]",
          position === "top" &&
            "left-1/2 top-[max(5.5rem,20vh)] flex max-h-[calc(100vh-max(5.5rem,20vh)-20vh)] -translate-x-1/2 flex-col overflow-hidden",
        )}
        onEscapeKeyDown={(e) => {
          onEscapeKeyDown?.(e);
          // A menu open in a field closes first; it sees the key after this does.
          if ((e.target as Element | null)?.closest?.("[data-keep-escape]")) e.preventDefault();
        }}
        {...props}
      >
        <PortalZoom
          className={cn(
            "relative rounded-xl border border-border/80 bg-popover p-6 text-popover-foreground shadow-[0_24px_64px_rgba(0,0,0,0.48)]",
            position === "top" && "flex min-h-0 flex-1 flex-col overflow-hidden p-0",
            className
          )}
        >
          {children}
          {showClose ? (
            <DialogPrimitive.Close
              aria-label="Close"
              className="absolute right-4 top-4 cursor-pointer rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-4 w-4" />
            </DialogPrimitive.Close>
          ) : null}
        </PortalZoom>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  )
}

export function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("flex flex-col gap-1.5 pr-7 text-left", className)} {...props} />
}
export function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("flex items-center justify-end gap-2.5 pt-3", className)} {...props} />
}
export function DialogTitle({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return <DialogPrimitive.Title className={cn("text-[16px] font-semibold tracking-tight", className)} {...props} />
}
export function DialogDescription({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return <DialogPrimitive.Description className={cn("text-[13px] leading-relaxed text-muted-foreground", className)} {...props} />
}
