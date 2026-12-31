import type { KeyboardEvent, ReactNode } from "react";
import { ChevronRight, GripVertical } from "lucide-react";
import { Reorder, useDragControls } from "motion/react";
import { Reveal } from "@/components/ui/reveal";
import { UsageBar } from "@/features/usage/UsageBar";
import { CHEVRON_TURN, move } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { useInspector } from "./inspectorContext";
import type { InspectorSectionId } from "./types";

const TITLES: Record<InspectorSectionId, string> = {
  "bot-soul": "Soul",
  "bot-jobs": "Jobs",
  "bot-schedules": "Schedules",
  "bot-memory": "Memory",
  "bot-files": "Files",
  environment: "Environment",
  context: "Context",
  usage: "Usage",
  changes: "Changes",
  connectors: "Connectors",
};

const AT_ONCE = { duration: 0 };

type Props = {
  id: InspectorSectionId;
  /** What is inside in a word or two, said while it is folded. */
  summary?: string;
  /** How full what it shows is, as a small bar beside that. */
  percent?: number;
  /** In the header while it is open, where the summary goes. */
  action?: ReactNode;
  children: ReactNode;
};

/** One block of the panel: folds by its header, and moves by the grip that shows on hover. */
export function InspectorSection({ id, summary, percent, action, children }: Props) {
  const { collapsed, toggle, dragging, onGrip, onDropped, onNudge } = useInspector();
  const controls = useDragControls();
  const open = !collapsed[id];
  const title = TITLES[id];

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    onNudge(id, e.key === "ArrowUp" ? -1 : 1);
  };

  return (
    <Reorder.Item
      as="section"
      value={id}
      data-section={id}
      dragListener={false}
      dragControls={controls}
      onDragEnd={onDropped}
      layout="position"
      // They glide to make way for one being moved; anything else that shifts them is there at once.
      transition={dragging ? move : AT_ONCE}
      dragTransition={{ bounceStiffness: 600, bounceDamping: 45 }}
      whileDrag={{ boxShadow: "var(--elevation-menu)" }}
      className="group/section relative border-b border-border/60 bg-sidebar last:border-b-0"
    >
      <div className="flex h-9 items-center pr-3 transition-colors hover:bg-hover">
        <button
          type="button"
          aria-label={`Move ${title}`}
          title="Drag to reorder"
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            onGrip();
            controls.start(e);
          }}
          onPointerUp={onDropped}
          onKeyDown={onKeyDown}
          className="flex h-6 w-3 shrink-0 cursor-grab touch-none items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity focus-ring focus-visible:opacity-100 active:cursor-grabbing group-hover/section:opacity-100"
        >
          <GripVertical className="size-3" />
        </button>
        <button
          type="button"
          className="focus-ring-inset flex h-full min-w-0 flex-1 items-center gap-1.5 text-left"
          onClick={() => toggle(id)}
          aria-expanded={open}
        >
          <ChevronRight className={cn("size-3.5 shrink-0 text-muted-foreground", CHEVRON_TURN, open && "rotate-90")} />
          <span className="shrink-0 text-sm font-medium text-sidebar-foreground">{title}</span>
          {!open && summary ? (
            <span className="ml-auto flex min-w-0 items-center gap-2 pl-2 text-meta text-muted-foreground">
              <span className="truncate tabular-nums">{summary}</span>
              {percent !== undefined ? <UsageBar percent={percent} className="w-7 shrink-0" /> : null}
            </span>
          ) : null}
        </button>
        {open && action ? <div className="-mr-1.5 shrink-0 pl-2">{action}</div> : null}
      </div>
      <Reveal open={open} className="space-y-1.5 px-3 pb-3 pt-0.5">
        {children}
      </Reveal>
    </Reorder.Item>
  );
}
