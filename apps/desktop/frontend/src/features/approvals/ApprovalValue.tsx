import { useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { ApprovalText } from "./ApprovalText";
import type { TextRun } from "./oddText";

/** How much of the end stays in view when the line is cut: that is where danger hides. */
const TAIL = 18;

type ApprovalValueProps = {
  text: string;
  /** What it is short for. */
  full?: string;
  split: (text: string) => TextRun[];
  /** Says whether it is cut, so what is left out can be said. */
  onCut: (cut: boolean) => void;
  onOpen?: () => void;
};

/** The closed row's one line, cut in the middle so its start and its end both show. */
export function ApprovalValue({ text, full, split, onCut, onOpen }: ApprovalValueProps) {
  const headRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = headRef.current;
    if (!el) return;
    const measure = () => onCut(el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1);
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(el);
    return () => watcher.disconnect();
  }, [text, onCut]);

  const chars = [...text];
  const at = chars.length > TAIL * 2 ? chars.length - TAIL : chars.length;
  return (
    <span
      dir="ltr"
      title={full}
      onClick={() => {
        if (window.getSelection()?.isCollapsed !== false) onOpen?.();
      }}
      className={cn("flex min-w-0 flex-1 items-baseline font-mono text-xs", onOpen && "cursor-pointer")}
    >
      <span ref={headRef} className="min-w-0 truncate whitespace-pre">
        <ApprovalText text={chars.slice(0, at).join("")} split={split} />
      </span>
      {at < chars.length ? (
        <span className="shrink-0 whitespace-pre">
          <ApprovalText text={chars.slice(at).join("")} split={split} />
        </span>
      ) : null}
    </span>
  );
}
