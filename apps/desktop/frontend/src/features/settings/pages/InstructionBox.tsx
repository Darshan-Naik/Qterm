import { useEffect, useRef, useState } from "react";
import { useUnsavedWork } from "@/hooks/useUnsavedWork";
import { resolveDraftOnPropChange, type SentDraft } from "./instructionDraft";

const TEXTAREA =
  "block min-h-28 w-full resize-y border-0 bg-transparent px-5 py-3.5 text-sm leading-relaxed placeholder:text-muted-foreground/70 focus-visible:outline-none";

/** A self-saving instructions textarea that never clobbers in-progress typing on save echo. */
export function InstructionBox({
  label,
  value,
  placeholder,
  onSave,
}: {
  label: string;
  value: string;
  placeholder: string;
  onSave: (next: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const lastPropRef = useRef(value);
  const lastSentRef = useRef<SentDraft | null>(null);

  useEffect(() => {
    const prev = lastPropRef.current;
    lastPropRef.current = value;
    const settled = resolveDraftOnPropChange(draftRef.current, prev, value, lastSentRef.current);
    lastSentRef.current = settled.sent;
    if (settled.draft !== draftRef.current) setDraft(settled.draft);
  }, [value]);

  useUnsavedWork(`instructions:${label}`, draft.trim() !== value.trim());
  return (
    <textarea
      value={draft}
      aria-label={label}
      placeholder={placeholder}
      spellCheck={false}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft.trim() !== value.trim()) {
          lastSentRef.current = { raw: draft, trimmed: draft.trim() };
          onSave(draft);
        }
      }}
      className={TEXTAREA}
    />
  );
}
