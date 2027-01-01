import { useDictation, useDictationInlineActive } from "./dictation";
import { DictationView } from "./DictationView";
import { useDictationEscape } from "./useDictationEscape";

/** Dictation headed anywhere that doesn't show it itself. */
export function DictationPill() {
  const { phase, text } = useDictation();
  const inlineActive = useDictationInlineActive();
  const active = phase !== "idle";

  useDictationEscape();

  if (!active || inlineActive) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-10 z-[120] flex justify-center px-6">
      <div className="pointer-events-auto min-w-[320px] max-w-[640px] rounded-2xl border border-border/60 bg-popover py-2 pl-2 pr-3 text-popover-foreground shadow-dialog">
        <DictationView phase={phase} text={text} />
      </div>
    </div>
  );
}
