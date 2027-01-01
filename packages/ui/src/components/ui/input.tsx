import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"
import { FIELD } from "./surfaces"

const inputVariants = cva(`flex w-full cursor-text ${FIELD}`, {
  variants: {
    controlSize: {
      sm: "h-7 px-2 text-xs",
      default: "h-8 px-2.5 text-sm",
      lg: "h-10 px-3.5 text-sm",
    },
  },
  defaultVariants: { controlSize: "default" },
})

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
