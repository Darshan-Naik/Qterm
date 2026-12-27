import type { ReactNode } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { ChipFace, chipClass, type ChipFaceProps } from "./ChipFace";
import { CHIP_LOOK } from "./chipLook";

const LABEL_CLASS =
  "inline-flex min-w-0 cursor-pointer items-center gap-1 rounded-sm underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

type PromptChipProps = ChipFaceProps & {
  title?: string;
  description?: string;
  /** What it was written as, when the label doesn't say. */
  meta?: string;
  /** Opens from the chip, with its description and meta. */
  details?: ReactNode;
  /** Goes where the chip points, rather than opening details. */
  onOpen?: () => void;
  /** For whoever draws it outside the app's own window, to open it there. */
  target?: { session?: string; href?: string };
  className?: string;
};

/** Something a message names or tags, in its text. */
export function PromptChip({
  title,
  description,
  meta,
  details,
  onOpen,
  target,
  className,
  ...look
}: PromptChipProps) {
  const { Icon, name, tone } = CHIP_LOOK[look.kind];
  const face = <ChipFace {...look} />;
  return (
    <span title={title ?? `${name}: ${look.label}`} className={chipClass(look.kind, className)}>
      {onOpen ? (
        <button
          type="button"
          onClick={onOpen}
          data-session={target?.session}
          data-href={target?.href}
          className={LABEL_CLASS}
        >
          {face}
        </button>
      ) : details || description || meta ? (
        <Popover>
          <PopoverTrigger type="button" className={LABEL_CLASS}>
            {face}
          </PopoverTrigger>
          <PopoverContent align="start" side="top" sideOffset={6} className="w-80 overflow-y-auto p-3">
            <div className="flex items-center gap-1.5">
              <Icon className={cn("size-3.5 shrink-0", tone)} />
              <span className="truncate text-xs font-semibold text-foreground">{look.label}</span>
              <span className="ml-auto shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                {name}
              </span>
            </div>
            {details}
            {description ? (
              <p className="mt-1.5 max-h-48 overflow-y-auto text-[11.5px] leading-relaxed text-muted-foreground">
                {description}
              </p>
            ) : null}
            {meta ? <p className="mt-1.5 break-all font-mono text-[10.5px] text-muted-foreground/80">{meta}</p> : null}
          </PopoverContent>
        </Popover>
      ) : (
        face
      )}
    </span>
  );
}
