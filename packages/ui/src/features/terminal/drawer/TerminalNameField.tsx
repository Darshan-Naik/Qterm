import { useEffect, useRef, useState } from "react";
import { renameSession } from "@/lib/sessionRename";
import type { SessionInfo } from "@/store/ui";

/** A terminal's name being typed, in its tab or its row. */
export function TerminalNameField({ terminal, onDone }: { terminal: SessionInfo; onDone: () => void }) {
  const [draft, setDraft] = useState(terminal.name);
  const inputRef = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  const ready = useRef(false);

  // After the menu that asked for it has given its focus back.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      el.select();
      ready.current = true;
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  const finish = (save: boolean) => {
    if (done.current) return;
    done.current = true;
    onDone();
    if (save) void renameSession(terminal.id, draft);
  };

  return (
    <input
      ref={inputRef}
      aria-label="Terminal name"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (ready.current) finish(true);
      }}
      onMouseDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.nativeEvent.isComposing || (e.key !== "Enter" && e.key !== "Escape")) return;
        e.preventDefault();
        finish(e.key === "Enter");
      }}
      className="h-5 min-w-0 flex-1 rounded border border-input bg-background px-1 text-xs text-foreground focus-ring"
    />
  );
}
