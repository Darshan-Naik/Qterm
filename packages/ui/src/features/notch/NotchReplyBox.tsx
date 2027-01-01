import type { RefObject } from "react";
import { ArrowUp } from "lucide-react";
import { PromptInput, type PromptInputHandle } from "@/features/prompt/PromptInput";
import type { PromptMenu } from "@/features/prompt/usePromptMenuParts";

type NotchReplyBoxProps = {
  inputRef: RefObject<PromptInputHandle | null>;
  text: string;
  /** Its list opens below the box and in the flow, so the notch grows to fit it. */
  menu: PromptMenu;
  onChange: (text: string) => void;
  /** Pressed: it wants the keyboard. */
  onPress: () => void;
  onBlur: () => void;
  onSend: () => void;
  onEscape: () => void;
};

/** The box a reply is typed in. */
export function NotchReplyBox({ inputRef, text, menu, onChange, onPress, onBlur, onSend, onEscape }: NotchReplyBoxProps) {
  return (
    <div
      className="mt-2"
      // A press on Send or the menu leaves the keyboard with the box.
      onMouseDown={(e) => {
        if (!inputRef.current?.element?.contains(e.target as Node)) e.preventDefault();
      }}
    >
      <div className="flex items-end gap-1.5 rounded-xl border border-white/10 bg-white/10 p-1.5 focus-within:border-white/30">
        <PromptInput
          {...menu.inputProps}
          ref={inputRef}
          value={text}
          placeholder="Reply to the agent: / commands, @ files"
          ariaLabel="Reply to the agent"
          onChange={(next, field) => {
            onChange(next);
            menu.track(field);
          }}
          onSelect={menu.track}
          // Not a focus: that never comes in a window without the keyboard.
          onPointerDown={onPress}
          onBlur={onBlur}
          onKeyDown={(e) => {
            if (menu.handleKey(e)) return;
            if (e.key === "Escape") {
              e.preventDefault();
              onEscape();
            } else if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              onSend();
            }
          }}
          className="max-h-24 px-1.5 py-1 text-xs leading-4 text-white"
          placeholderClassName="text-white/40"
        />
        <button
          type="button"
          onClick={onSend}
          disabled={!text.trim()}
          aria-label="Send reply"
          className="flex size-6 shrink-0 items-center justify-center rounded-full bg-white text-black transition-opacity disabled:opacity-35 data-[lit]:opacity-90"
        >
          <ArrowUp className="size-3.5" />
        </button>
      </div>
      {menu.popup}
    </div>
  );
}
