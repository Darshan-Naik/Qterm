import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { ChevronsUpDown } from "lucide-react"
import { cn } from "@/lib/utils"
import { FIELD } from "./surfaces"

const nativeSelectVariants = cva(
  `w-full cursor-pointer appearance-none ${FIELD}`,
  {
    variants: {
      controlSize: {
        sm: "h-7 pl-2 pr-7 text-xs",
        default: "h-8 pl-2.5 pr-8 text-sm",
        lg: "h-10 pl-3.5 pr-9 text-sm",
      },
    },
    defaultVariants: { controlSize: "default" },
  }
)

export interface NativeSelectProps
  extends React.ComponentProps<"select">,
    VariantProps<typeof nativeSelectVariants> {
  wrapperClassName?: string
}

export const NativeSelect = React.forwardRef<HTMLSelectElement, NativeSelectProps>(
  ({ className, wrapperClassName, controlSize, children, ...props }, ref) => (
    <div className={cn("relative inline-flex w-full items-center", wrapperClassName)}>
      <select
        ref={ref}
        className={cn(nativeSelectVariants({ controlSize, className }))}
        {...props}
      >
        {children}
      </select>
      <ChevronsUpDown
        aria-hidden
        className="pointer-events-none absolute right-2.5 size-3.5 text-muted-foreground/80"
      />
    </div>
  )
)
NativeSelect.displayName = "NativeSelect"
