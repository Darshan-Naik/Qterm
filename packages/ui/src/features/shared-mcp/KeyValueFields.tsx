import { useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";

type Row = { id: number; name: string; value: string };

type KeyValueFieldsProps = {
  label: string;
  /** What one of them is called: "variable". */
  one: string;
  /** Read once: what is typed is kept here, a name half written too. */
  initial: Readonly<Record<string, string>>;
  onChange: (next: Record<string, string>) => void;
  /** Names with a value the app has and doesn't show. */
  saved?: readonly string[];
  /** Names that need a value before the server works. */
  required?: readonly string[];
  namePlaceholder: string;
};

/** Names with a value each: a server's variables, or its headers. */
export function KeyValueFields({ label, one, initial, onChange, saved = [], required = [], namePlaceholder }: KeyValueFieldsProps) {
  const nextId = useRef(0);
  const [rows, setRows] = useState<Row[]>(() => Object.entries(initial).map(([name, value]) => ({ id: nextId.current++, name, value })));
  const change = (next: Row[]) => {
    setRows(next);
    onChange(Object.fromEntries(next.filter((r) => r.name.trim()).map((r) => [r.name.trim(), r.value])));
  };
  const edit = (id: number, part: Partial<Row>) => change(rows.map((r) => (r.id === id ? { ...r, ...part } : r)));
  const hint = (name: string) => {
    if (saved.includes(name)) return "Saved";
    if (/^authorization$/i.test(name)) return "Bearer …";
    return required.includes(name) ? "Needs a value" : "Value";
  };

  return (
    <div role="group" aria-label={label} className="space-y-1.5">
      <span className="block text-xs font-medium text-muted-foreground">{label}</span>
      {rows.map((row) => (
        <div key={row.id} className="flex items-center gap-2">
          <Input
            value={row.name}
            onChange={(e) => edit(row.id, { name: e.target.value })}
            placeholder={namePlaceholder}
            aria-label={`Name of the ${one}`}
            autoComplete="off"
            autoFocus={!row.name}
            spellCheck={false}
            className="min-w-0 flex-2 font-mono"
          />
          <Input
            value={row.value}
            onChange={(e) => edit(row.id, { value: e.target.value })}
            placeholder={hint(row.name.trim())}
            aria-label={`Value of ${row.name || `the ${one}`}`}
            autoComplete="off"
            spellCheck={false}
            className="min-w-0 flex-3 font-mono"
          />
          <IconButton size="md" label={`Remove ${row.name || one}`} className="[&_svg]:size-3.5" onClick={() => change(rows.filter((r) => r.id !== row.id))}>
            <X />
          </IconButton>
        </div>
      ))}
      <Button
        size="sm"
        type="button"
        variant="ghost"
        className="-ml-2.5 text-muted-foreground"
        onClick={() => setRows([...rows, { id: nextId.current++, name: "", value: "" }])}
      >
        <Plus />
        Add {one}
      </Button>
    </div>
  );
}
