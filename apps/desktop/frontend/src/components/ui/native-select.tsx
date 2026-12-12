import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { ChevronsUpDown } from "lucide-react"
import { cn } from "@/lib/utils"

const nativeSelectVariants = cva(
  "w-full cursor-pointer appearance-none rounded-lg border border-input/90 bg-background/60 font-normal text-foreground shadow-xs transition-[border-color,box-shadow,background-color] duration-150 hover:border-foreground/20 hover:bg-background/80 focus-visible:border-ring/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-50",
  {
    variants: {
      controlSize: {
        sm: "h-8 pl-2.5 pr-8 text-[12.5px]",
        default: "h-9 pl-3 pr-9 text-[13px]",
        lg: "h-10 pl-3.5 pr-9 text-[13.5px]",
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
