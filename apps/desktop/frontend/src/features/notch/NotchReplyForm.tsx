import { useRef, useState, type FormEvent } from "react";
import { Send } from "lucide-react";
import { setNotchTyping } from "./notchApi";

type NotchReplyFormProps = {
  displayId: number;
  placeholder?: string;
  onReply: (text: string) => void;
  onEscape: () => void;
};

/** The quick reply under an alert. Typing holds the alert open. */
export function NotchReplyForm({ displayId, placeholder, onReply, onEscape }: NotchReplyFormProps) {
  const [text, setText] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    setText("");
    void setNotchTyping(displayId, false);
    onReply(trimmed);
  };

  return (
    <form onSubmit={submit} className="flex items-center gap-1.5">
      <input
        ref={inputRef}
        type="text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onFocus={() => void setNotchTyping(displayId, true)}
        onBlur={() => void setNotchTyping(displayId, false)}
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          e.stopPropagation();
          inputRef.current?.blur();
          onEscape();
        }}
        placeholder={placeholder}
        className="h-7 min-w-0 flex-1 rounded-lg border border-white/12 bg-white/[0.08] px-2.5 text-[11.5px] text-white placeholder:text-white/40 focus:border-white/30 focus:outline-none"
      />
      <button
        type="submit"
        disabled={!text.trim()}
        aria-label="Send reply"
        className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-white text-black transition-opacity hover:opacity-90 disabled:cursor-default disabled:opacity-35"
      >
        <Send className="size-3" />
      </button>
    </form>
  );
}
