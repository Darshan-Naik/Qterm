import type { ReactNode } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

type Props = {
  id: string;
  title: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
  summary?: string;
};

/** Foldable inspector block. One job per section. */
export function InspectorSection({ id, title, open, onToggle, children, summary }: Props) {
  return (
    <section className="border-b border-sidebar-border/50 last:border-b-0" data-section={id}>
      <button
        type="button"
        className="flex w-full items-center gap-1.5 px-3 py-2 text-left hover:bg-sidebar-accent/40"
        onClick={onToggle}
        aria-expanded={open}
      >
        {open ? <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" /> : <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />}
        <span className="flex-1 text-[12.5px] font-medium text-sidebar-foreground">{title}</span>
        {summary ? (
          <span className={cn("max-w-[45%] truncate text-[11px] text-muted-foreground")}>{summary}</span>
        ) : null}
      </button>
      {open ? <div className="space-y-1.5 px-3 pb-3 pt-0.5">{children}</div> : null}
    </section>
  );
}
