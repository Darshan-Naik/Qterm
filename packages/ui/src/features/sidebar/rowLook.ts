import { cn } from "@/lib/utils";
import type { RollupStatus } from "./sidebarStatus";

/** The open row, of any kind: a wash the tree's lines show through, not the fill a picked item has in a menu. */
export const ROW_ACTIVE = "bg-primary/10 font-medium text-foreground";

const STATUS_TEXT: Record<RollupStatus, string> = {
  failed: "text-status-error hover:text-status-error",
  waiting: "text-status-waiting hover:text-status-waiting",
  working: "",
  done: "text-status-success hover:text-status-success",
};

/**
 * How a row looks, said in its text: brighter while it is open, in a colour for
 * what it needs from the user. A fill is only under the pointer, on the row in
 * front and on the selected ones.
 */
export function rowLook(row: {
  active?: boolean;
  open?: boolean;
  selected?: boolean;
  /** Its menu is open. */
  menuOpen?: boolean;
  status?: RollupStatus | null;
}): string {
  return cn(
    "text-xs leading-tight transition-colors",
    row.selected
      ? "bg-primary/20 text-foreground"
      : row.active
        ? ROW_ACTIVE
        : cn(
            "hover:bg-hover hover:text-foreground",
            row.open ? "text-foreground/85" : "text-muted-foreground",
            row.menuOpen && "bg-hover"
          ),
    row.status && STATUS_TEXT[row.status]
  );
}

/** The hover-only button at a row's end: it stands where the row's time is. Under a finger the row's menu has it (TouchMenuButton). */
export const ROW_ACTION =
  "pointer-events-none absolute right-3 top-1/2 z-10 flex size-5 -translate-y-1/2 items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity focus-ring hover:text-foreground focus-visible:pointer-events-auto focus-visible:opacity-100 group-hover/row:pointer-events-auto group-hover/row:opacity-100 pointer-coarse:hidden";
