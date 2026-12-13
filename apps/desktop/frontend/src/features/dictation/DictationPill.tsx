import { useEffect } from "react";
import { cancelDictation, useDictation, useDictationInlineActive } from "./dictation";
import { DictationView } from "./DictationView";

export function DictationPill() {
  const { phase, text } = useDictation();
  const inlineActive = useDictationInlineActive();
  const active = phase !== "idle";

  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      cancelDictation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [active]);

  if (!active || inlineActive) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-10 z-[120] flex justify-center px-6">
      <div className="pointer-events-auto min-w-[300px] max-w-[640px] rounded-2xl border border-border/70 bg-popover py-2 pl-2 pr-3 text-popover-foreground shadow-lg">
        <DictationView phase={phase} text={text} />
      </div>
    </div>
  );
}
