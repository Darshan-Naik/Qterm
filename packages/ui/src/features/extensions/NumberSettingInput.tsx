import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";

/** A number, kept when it is left or on Enter. What isn't one goes back to what it was. */
export function NumberSettingInput({
  value,
  onCommit,
}: {
  value: unknown;
  onCommit: (next: number) => void;
}) {
  const [draft, setDraft] = useState(() =>
    value === undefined || value === null ? "" : String(value)
  );

  useEffect(() => {
    setDraft(value === undefined || value === null ? "" : String(value));
  }, [value]);

  const commit = () => {
    const trimmed = draft.trim();
    const n = Number(trimmed);
    if (!trimmed || !Number.isFinite(n)) {
      setDraft(value === undefined || value === null ? "" : String(value));
      return;
    }
    if (n !== value) onCommit(n);
  };

  return (
    <Input
      inputMode="decimal"
      className="w-24"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.currentTarget.blur();
        }
      }}
    />
  );
}
