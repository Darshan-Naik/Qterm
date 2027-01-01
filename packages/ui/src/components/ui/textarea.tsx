import * as React from "react"
import { cn } from "@/lib/utils"
import { FIELD } from "./surfaces"

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.ComponentProps<"textarea">>(
  ({ className, ...props }, ref) => (
    <textarea
      ref={ref}
      className={cn("flex min-h-[88px] w-full cursor-text resize-y px-2.5 py-2 text-sm leading-relaxed", FIELD, className)}
      {...props}
    />
  )
)
Textarea.displayName = "Textarea"
