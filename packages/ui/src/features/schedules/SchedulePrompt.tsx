import { useLayoutEffect, useRef, useState } from "react";
import { PromptText } from "@/features/prompt";
import { cn } from "@/lib/utils";

/** The prompt, cut to a few lines until asked for: some run to pages, and the runs below are what the page is for. */
export function SchedulePrompt({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  const ref = useRef<HTMLParagraphElement>(null);

  useLayoutEffect(() => {
    const box = ref.current;
    if (!box || open) return;
    const measure = () => setLong(box.scrollHeight > box.clientHeight + 1);
    measure();
    // Narrower, the same prompt takes more lines.
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [text, open]);

  return (
    <div className="flex flex-1 flex-col overflow-hidden rounded-lg border border-border/60 bg-card/40">
      <p
        ref={ref}
        className={cn(
          "select-text whitespace-pre-wrap break-words px-4 py-3 text-sm leading-relaxed text-foreground/90",
          !open && "max-h-44 overflow-hidden",
          !open && long && "[mask-image:linear-gradient(to_bottom,black_60%,transparent)]"
        )}
      >
        <PromptText text={text} />
      </p>
      {long || open ? (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="mt-auto border-t border-border/40 px-4 py-1.5 text-left text-xs text-muted-foreground transition-colors hover:bg-hover hover:text-foreground focus-ring-inset"
        >
          {open ? "Show less" : "Show all"}
        </button>
      ) : null}
    </div>
  );
}
