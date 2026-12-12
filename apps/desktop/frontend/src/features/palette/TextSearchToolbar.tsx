import type { KeyboardEvent } from "react";
import { CaseSensitive, WholeWord } from "lucide-react";
import { ToolbarToggle } from "./ToolbarToggle";

const globInput =
  "h-6 min-w-0 flex-1 rounded-md bg-secondary/60 px-2 font-mono text-[11.5px] outline-none placeholder:font-sans placeholder:text-muted-foreground/70 focus-visible:ring-1 focus-visible:ring-ring/40";

export function TextSearchToolbar({
  caseSensitive,
  wholeWord,
  include,
  exclude,
  onToggleCase,
  onToggleWord,
  onInclude,
  onExclude,
}: {
  caseSensitive: boolean;
  wholeWord: boolean;
  include: string;
  exclude: string;
  onToggleCase: () => void;
  onToggleWord: () => void;
  onInclude: (v: string) => void;
  onExclude: (v: string) => void;
}) {
  // Keys typed in the glob fields stay there instead of driving the list.
  const keep = (e: KeyboardEvent) => {
    if (e.key !== "Escape") e.stopPropagation();
  };
  return (
    <div className="flex shrink-0 items-center gap-1.5 px-3 py-1.5">
      <ToolbarToggle label="Match case" active={caseSensitive} onClick={onToggleCase}>
        <CaseSensitive className="size-3.5" />
      </ToolbarToggle>
      <ToolbarToggle label="Match whole word" active={wholeWord} onClick={onToggleWord}>
        <WholeWord className="size-3.5" />
      </ToolbarToggle>
      <input
        aria-label="Files to include"
        value={include}
        onChange={(e) => onInclude(e.target.value)}
        onKeyDown={keep}
        placeholder="Include, e.g. *.ts, src/**"
        spellCheck={false}
        className={globInput}
      />
      <input
        aria-label="Files to exclude"
        value={exclude}
        onChange={(e) => onExclude(e.target.value)}
        onKeyDown={keep}
        placeholder="Exclude, e.g. **/*.test.ts"
        spellCheck={false}
        className={globInput}
      />
    </div>
  );
}
