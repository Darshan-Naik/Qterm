import type { ReactNode } from "react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export const TRAIL_MENU = "max-h-[min(60vh,28rem)] w-64 overflow-y-auto";

/** One part of the trail above a file. It opens what stands beside it. */
export function TrailPart({
  label,
  icon,
  last,
  children,
}: {
  label: string;
  icon?: ReactNode;
  last: boolean;
  children: ReactNode;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        data-truncate-title={label}
        className={cn(
          "inline-flex h-[18px] min-w-0 cursor-pointer items-center gap-1 rounded-sm px-0.5 leading-none transition-colors focus-ring hover:bg-hover hover:text-foreground data-[state=open]:bg-hover data-[state=open]:text-foreground",
          last ? "shrink text-foreground/90" : "shrink-[2] text-muted-foreground",
        )}
      >
        {icon}
        <span className="truncate">{label}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className={TRAIL_MENU} onCloseAutoFocus={(e) => e.preventDefault()}>
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
