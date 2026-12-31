import { forwardRef, type ComponentProps } from "react";
import { cn } from "@/lib/utils";

const SIZES = {
  sm: "size-6 [&_svg]:size-3.5",
  md: "size-7 [&_svg]:size-4",
  lg: "size-8 [&_svg]:size-4",
} as const;

export type IconButtonProps = ComponentProps<"button"> & {
  /** What it does, in a word or two: its tooltip and its name. A shortcut goes last: "Search (⌘K)". */
  label: string;
  /** sm in a row or a panel's header (24px), md in a bar or card row (28px), lg in a page toolbar (32px). */
  size?: keyof typeof SIZES;
  /** On, or the thing it opens is open. */
  active?: boolean;
  tone?: "default" | "danger";
};

/**
 * A button that is only an icon. One size of target, hover and focus for all
 * of them, and never one without a name.
 */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ label, size = "sm", active = false, tone = "default", className, ...props }, ref) => (
    <button
      ref={ref}
      type="button"
      title={label}
      aria-label={label.replace(/\s*\([^)]*\)$/, "")}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-md text-muted-foreground transition-[color,background-color,opacity,scale] focus-ring active:scale-[0.94] disabled:pointer-events-none disabled:opacity-40",
        SIZES[size],
        tone === "danger"
          ? "hover:bg-destructive/12 hover:text-destructive"
          : "hover:bg-hover hover:text-foreground data-[state=open]:bg-hover data-[state=open]:text-foreground",
        active && "bg-hover text-foreground",
        className
      )}
      {...props}
    />
  )
);
IconButton.displayName = "IconButton";
