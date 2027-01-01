import { useEffect, useRef } from "react";
import { DocumentNotice } from "@/components/DocumentNotice";
import { useEditedText } from "@/hooks/useEditedText";
import { type DocIo } from "@/lib/textDocument";
import { textButton } from "./styles";

type Props = {
  /** One per bot and text (botTexts.ts): what was typed is found again by it. */
  textKey: string;
  /** What the user is told is unsaved. */
  path: string;
  io: () => DocIo;
  label: string;
  placeholder?: string;
  /** What saving does, beside the buttons. */
  hint: string;
  /** Only when the user just asked to edit: a draft that comes back mustn't take the caret from the chat. */
  autoFocus: boolean;
  onDone: () => void;
  /** Went off screen, whether or not there was anything typed. */
  onLeft?: () => void;
};

/**
 * A bot's soul or memory while it is edited. What is typed outlives the
 * section: folding it, another panel tab or another session all unmount this.
 */
export function BotTextEditor({ textKey, path, io, label, placeholder, hint, autoFocus, onDone, onLeft }: Props) {
  const { doc, state } = useEditedText(io, { key: textKey, path, keeps: true });
  const left = useRef(onLeft);
  left.current = onLeft;
  useEffect(() => () => left.current?.(), []);
  return (
    <div className="flex flex-col gap-1.5">
      <DocumentNotice
        boxed
        inApp
        disk={state.disk}
        onKeepMine={() => void doc.save("mine").then((saved) => saved && onDone())}
        onUseTheirs={doc.useTheirs}
        onSave={() => void doc.save("save").then((saved) => saved && onDone())}
        onDiscard={() => {
          doc.revert();
          onDone();
        }}
      />
      <textarea
        value={state.text}
        onChange={(e) => doc.edit(e.target.value)}
        readOnly={!state.loaded}
        rows={10}
        autoFocus={autoFocus}
        aria-label={label}
        placeholder={placeholder}
        className="min-h-[96px] resize-y rounded-md border border-input bg-background px-2 py-1.5 text-xs leading-relaxed text-foreground outline-none focus-ring"
      />
      {state.error ? <p className="text-meta text-destructive">{state.error}</p> : null}
      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={!state.loaded || state.saving || state.disk.kind === "changed"}
          className={textButton}
          onClick={() => void doc.save("save").then((saved) => saved && onDone())}
        >
          {state.saving ? "Saving…" : "Save"}
        </button>
        <button
          type="button"
          disabled={state.saving}
          className={textButton}
          onClick={() => {
            doc.revert();
            onDone();
          }}
        >
          Cancel
        </button>
        <span className="ml-auto text-meta text-muted-foreground">{hint}</span>
      </div>
    </div>
  );
}
