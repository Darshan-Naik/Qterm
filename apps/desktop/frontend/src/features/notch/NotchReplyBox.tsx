import { useLayoutEffect, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { ArrowUp } from "lucide-react";

const MAX_HEIGHT = 96;

/** What a prompt menu (commands, files) adds to the box. */
export type ReplyMenu = {
  /** Above the box: what was picked. */
  chips?: ReactNode;
  /** Below the box and in the flow, so the notch grows to fit it. */
  popup?: ReactNode;
  /** First look at a key. True when the menu took it. */
  onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => boolean;
  /** The text or the caret moved. */
  onCaret: (box: HTMLTextAreaElement) => void;
};

type NotchReplyBoxProps = {
  inputRef: RefObject<HTMLTextAreaElement | null>;
  text: string;
  menu?: ReplyMenu;
  onChange: (text: string) => void;
  /** Pressed: it wants the keyboard. */
  onPress: () => void;
  onBlur: () => void;
  onSend: () => void;
  onEscape: () => void;
};

/** The box a reply is typed in. */
export function NotchReplyBox({ inputRef, text, menu, onChange, onPress, onBlur, onSend, onEscape }: NotchReplyBoxProps) {
  // As tall as the text, up to a point.
  useLayoutEffect(() => {
    const box = inputRef.current;
    if (!box) return;
    box.style.height = "auto";
    box.style.height = `${Math.min(box.scrollHeight, MAX_HEIGHT)}px`;
  }, [inputRef, text]);

  return (
    <div
      className="mt-2"
      // A press on Send or the menu leaves the keyboard with the box.
      onMouseDown={(e) => {
        if (e.target !== inputRef.current) e.preventDefault();
      }}
    >
      {menu?.chips ? <div className="pb-1.5">{menu.chips}</div> : null}
      <div className="flex items-end gap-1.5 rounded-xl border border-white/10 bg-white/10 p-1.5 focus-within:border-white/30">
        <textarea
          ref={inputRef}
          rows={1}
          value={text}
          placeholder="Reply to the agent"
          aria-label="Reply to the agent"
          onChange={(e) => {
            onChange(e.target.value);
            menu?.onCaret(e.target);
          }}
          onSelect={(e) => menu?.onCaret(e.currentTarget)}
          // Not onFocus: that never fires in a window without the keyboard.
          onPointerDown={onPress}
          onBlur={onBlur}
          onKeyDown={(e) => {
            if (menu?.onKeyDown(e)) return;
            if (e.key === "Escape") {
              e.preventDefault();
              onEscape();
            } else if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              onSend();
            }
          }}
          className="min-w-0 flex-1 select-text resize-none bg-transparent px-1.5 py-1 text-[12px] leading-4 text-white outline-none placeholder:text-white/40"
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
      {menu?.popup}
    </div>
  );
}
