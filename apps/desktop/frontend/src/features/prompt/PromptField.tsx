import { useRef, type KeyboardEvent } from "react";
import { Textarea } from "@/components/ui/textarea";
import { DictateButton, DictationView, useDictation, useInlineDictation } from "@/features/dictation";
import { cn } from "@/lib/utils";
import { usePromptMenu } from "./usePromptMenu";

type PromptFieldProps = {
  value: string;
  onChange: (value: string) => void;
  /** ⌘Enter. */
  onSubmit?: () => void;
  projectId?: string;
  folder?: string;
  adapterId?: string;
  /** Off while what is written isn't for an agent: a plain box. */
  prompt?: boolean;
  placeholder?: string;
  ariaLabel: string;
  rows?: number;
  autoFocus?: boolean;
  className?: string;
};

/** A prompt written in a form: the "/" and "@" menu, the chips, and dictation. */
export function PromptField({
  value,
  onChange,
  onSubmit,
  projectId,
  folder,
  adapterId,
  prompt = true,
  placeholder,
  ariaLabel,
  rows = 5,
  autoFocus,
  className,
}: PromptFieldProps) {
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const menu = usePromptMenu({
    value,
    onChange,
    inputRef,
    checkout: projectId,
    folder,
    adapterId,
    // Pushes what is under it down: a floating one would be cut off by the dialog.
    placement: "inline",
    enabled: prompt,
  });
  const dictating = useInlineDictation(inputRef);
  const dictation = useDictation();

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (menu.handleKey(e)) return;
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !e.nativeEvent.isComposing && onSubmit) {
      e.preventDefault();
      onSubmit();
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="relative">
        <Textarea
          ref={inputRef}
          autoFocus={autoFocus}
          rows={rows}
          value={value}
          spellCheck={false}
          placeholder={placeholder}
          aria-label={ariaLabel}
          onChange={(e) => {
            onChange(e.target.value);
            menu.track(e.target);
          }}
          onSelect={(e) => menu.track(e.currentTarget)}
          onKeyDown={onKeyDown}
          className={cn("block pr-10", className)}
          {...menu.inputProps}
        />
        {dictating && dictation.phase !== "idle" ? (
          <div className="absolute inset-0 overflow-y-auto rounded-lg border border-[color:var(--color-status-waiting)] bg-popover px-2 py-1.5 pr-10">
            <DictationView phase={dictation.phase} text={dictation.text} before={value} />
          </div>
        ) : null}
        <DictateButton inputRef={inputRef} className="absolute right-1.5 top-1.5" />
      </div>
      {menu.popup}
      {menu.chips}
    </div>
  );
}
