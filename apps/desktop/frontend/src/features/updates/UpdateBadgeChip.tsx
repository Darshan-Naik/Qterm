import { Check, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { UpdateBadge } from "./updateCopy";

const TONE: Record<UpdateBadge["tone"], string> = {
  active: "bg-primary/15 font-semibold text-primary",
  waiting: "bg-status-waiting/15 font-semibold text-status-waiting",
  error: "bg-destructive/15 font-semibold text-destructive",
  quiet: "bg-muted font-medium text-muted-foreground",
  ok: "bg-status-success/15 font-semibold text-status-success",
};

export function UpdateBadgeChip({ badge }: { badge: UpdateBadge }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] tabular-nums", TONE[badge.tone])}>
      {badge.busy ? <Loader2 className="size-2.5 animate-spin" /> : badge.tone === "ok" ? <Check className="size-2.5" /> : null}
      {badge.label}
    </span>
  );
}
