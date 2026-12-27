import type { KeyboardEvent } from "react";
import { DictateButton, DictationView, useDictation, useInlineDictation } from "@/features/dictation";
import { cn } from "@/lib/utils";
import { PromptInput } from "./PromptInput";
import { usePromptInput } from "./usePromptInput";
import { usePromptMenu } from "./usePromptMenu";

type PromptFieldProps = {
  value: string;
  onChange: (value: string) => void;
  /** ⌘Enter. */
  onSubmit?: () => void;
  projectId?: string;
  folder?: string;
  adapterId?: string;
  /** Opens the form's agent and model picker: with it, the box offers "/model". */
  onPickModel?: (search?: string) => void;
  /** Off while what is written isn't for an agent: a plain box. */
  prompt?: boolean;
  placeholder?: string;
  ariaLabel: string;
  rows?: number;
  autoFocus?: boolean;
  className?: string;
};

/** The look of a form's text area (components/ui/textarea). */
const FIELD_CLASS =
  "max-h-72 w-full rounded-lg border border-input/90 bg-background/60 py-2.5 pl-3 pr-10 text-[13px] leading-relaxed text-foreground shadow-xs transition-[border-color,box-shadow,background-color] duration-150 hover:border-foreground/20 focus-within:border-ring/80 focus-within:ring-2 focus-within:ring-ring/25";

/** A prompt written in a form: the menu, the chips, and dictation. */
export function PromptField({
  value,
  onChange,
  onSubmit,
  projectId,
  folder,
  adapterId,
  onPickModel,
  prompt = true,
  placeholder,
  ariaLabel,
  rows = 5,
  autoFocus,
  className,
}: PromptFieldProps) {
  const { inputRef, elementRef } = usePromptInput();
  const menu = usePromptMenu({
    value,
    onChange,
    inputRef,
    checkout: projectId,
    folder,
    adapterId,
    onPickModel,
    // Pushes what is under it down: a floating one would be cut off by the dialog.
    placement: "inline",
    enabled: prompt,
  });
  const dictating = useInlineDictation(elementRef);
  const dictation = useDictation();

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (menu.handleKey(e)) return;
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && onSubmit) {
      e.preventDefault();
      onSubmit();
    }
  };

  return (
    <div>
      <div className="relative flex">
        <PromptInput
          {...menu.inputProps}
          ref={inputRef}
          autoFocus={autoFocus}
          rows={rows}
          value={value}
          placeholder={placeholder}
          ariaLabel={ariaLabel}
          onChange={(next, field) => {
            onChange(next);
            menu.track(field);
          }}
          onSelect={menu.track}
          onKeyDown={onKeyDown}
          className={cn(FIELD_CLASS, className)}
          placeholderClassName="border-transparent bg-transparent shadow-none"
        />
        {dictating && dictation.phase !== "idle" ? (
          <div className="absolute inset-0 overflow-y-auto rounded-lg border border-[color:var(--color-status-waiting)] bg-popover px-2 py-1.5 pr-10">
            <DictationView phase={dictation.phase} text={dictation.text} before={value} />
          </div>
        ) : null}
        <DictateButton inputRef={elementRef} className="absolute right-1.5 top-1.5" />
      </div>
      {menu.popup}
    </div>
  );
}
