import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

const inputVariants = cva(
  "flex w-full cursor-text rounded-lg border border-input/90 bg-background/60 font-normal text-foreground shadow-xs transition-[border-color,box-shadow,background-color] duration-150 placeholder:text-muted-foreground/70 hover:border-foreground/20 focus-visible:border-ring/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-50",
  {
    variants: {
      controlSize: {
        sm: "h-8 px-2.5 text-[12.5px]",
        default: "h-9 px-3 text-[13px]",
        lg: "h-10 px-3.5 text-[13.5px]",
      },
    },
    defaultVariants: { controlSize: "default" },
  }
)

export interface InputProps
  extends React.ComponentProps<"input">,
    VariantProps<typeof inputVariants> {}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, controlSize, ...props }, ref) => (
    <input
      type={type}
      className={cn(inputVariants({ controlSize, className }))}
      ref={ref}
      {...props}
    />
  )
)
Input.displayName = "Input"
