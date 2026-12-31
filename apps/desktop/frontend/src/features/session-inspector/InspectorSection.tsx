import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { CHEVRON_TURN } from "@/lib/motion";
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
    <section className="border-b border-border/60 last:border-b-0" data-section={id}>
      <button
        type="button"
        className="focus-ring-inset flex w-full items-center gap-1.5 px-3 py-2 text-left transition-colors hover:bg-hover"
        onClick={onToggle}
        aria-expanded={open}
      >
        <ChevronRight className={cn("size-3.5 shrink-0 text-muted-foreground", CHEVRON_TURN, open && "rotate-90")} />
        <span className="flex-1 text-sm font-medium text-sidebar-foreground">{title}</span>
        {summary ? (
          <span className={cn("max-w-[45%] truncate text-meta text-muted-foreground")}>{summary}</span>
        ) : null}
      </button>
      {open ? <div className="space-y-1.5 px-3 pb-3 pt-0.5">{children}</div> : null}
    </section>
  );
}
