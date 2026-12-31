import { Textarea } from "@/components/ui/textarea";

type WorktreeScriptFieldProps = {
  label: string;
  /** When it runs, or what it is for: a placeholder is gone once something is typed. */
  hint: string;
  placeholder: string;
  rows?: number;
  value: string;
  onChange: (value: string) => void;
};

/** One of the scripts a project's worktrees are set up and cleaned up with. */
export function WorktreeScriptField({ label, hint, placeholder, rows = 2, value, onChange }: WorktreeScriptFieldProps) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <Textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        rows={rows}
        spellCheck={false}
        className="min-h-[60px] font-mono text-xs"
      />
      <span className="text-meta text-muted-foreground">{hint}</span>
    </label>
  );
}
