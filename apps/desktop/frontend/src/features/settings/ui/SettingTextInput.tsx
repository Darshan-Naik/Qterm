import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { errorMessage } from "@/lib/errorMessage";

/** A line of text saved when it is left or on Enter; Escape puts back what was saved. */
export function SettingTextInput({
  label,
  value,
  placeholder,
  onSave,
}: {
  label: string;
  value: string;
  placeholder?: string;
  onSave: (value: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);

  const save = async () => {
    const next = draft.trim();
    setDraft(next);
    if (next === value) return;
    try {
      await onSave(next);
    } catch (e) {
      setDraft(value);
      toast.error(errorMessage(e, "Couldn't save the setting"));
    }
  };

  return (
    <Input
      aria-label={label}
      className="h-8 w-52 text-sm"
      placeholder={placeholder}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => void save()}
      data-keep-escape={draft === value ? undefined : ""}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        else if (e.key === "Escape") setDraft(value);
      }}
    />
  );
}
