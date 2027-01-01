import { useState } from "react";

/** A session's name being edited in its row. Escape leaves it as it was. */
export function SessionNameField({ name, onDone }: { name: string; onDone: (name: string | null) => void }) {
  const [draft, setDraft] = useState(name);
  return (
    <input
      autoFocus
      aria-label="Session name"
      value={draft}
      onFocus={(e) => e.currentTarget.select()}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => onDone(draft)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Enter") {
          e.preventDefault();
          onDone(draft);
        } else if (e.key === "Escape") {
          e.preventDefault();
          onDone(null);
        }
      }}
      className="h-5 min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none"
    />
  );
}
