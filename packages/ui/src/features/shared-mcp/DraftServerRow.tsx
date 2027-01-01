import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Reveal } from "@/components/ui/reveal";
import { valuesNeeded, type Draft } from "./drafts";
import { ServerFields } from "./ServerFields";
import { serverTarget } from "./serverLines";

/** One of several servers read at once: whether to add it, and its details to change first. */
export function DraftServerRow({ draft, problem, onChange }: { draft: Draft; problem: string; onChange: (next: Draft) => void }) {
  const [open, setOpen] = useState(false);
  const target = serverTarget(draft.config);
  const note = draft.on ? problem || valuesNeeded(draft) : "";
  return (
    <li className="px-3 py-2.5">
      <div className="flex items-center gap-3">
        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
          <input
            type="checkbox"
            className="shrink-0 accent-primary"
            checked={draft.on}
            onChange={(e) => onChange({ ...draft, on: e.target.checked })}
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{draft.name || "No name"}</span>
            <span className="mt-0.5 block truncate font-mono text-meta text-muted-foreground" data-truncate-title={target}>
              {target}
            </span>
            {note ? <span className="mt-0.5 block text-xs text-status-waiting">{note}</span> : null}
          </span>
        </label>
        <Button size="sm" type="button" variant="ghost" className="text-muted-foreground" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Done" : "Edit"}
        </Button>
      </div>
      <Reveal open={open} className="pb-1.5 pl-6 pt-3">
        <ServerFields value={draft} required={draft.required} onChange={(next) => onChange({ ...draft, ...next })} />
      </Reveal>
    </li>
  );
}
