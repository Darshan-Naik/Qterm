import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { DraftServerRow } from "./DraftServerRow";
import { draftProblem, emptyDraft, toDraft, type Draft } from "./drafts";
import { parseServers } from "./parseServers";
import { ServerFields } from "./ServerFields";

export type CustomInput = {
  text: string;
  /** What couldn't be read of it. */
  problem: string;
  drafts: Draft[];
};

export const NO_INPUT: CustomInput = { text: "", problem: "", drafts: [] };

const EXAMPLE = `https://mcp.example.com/mcp
npx -y @scope/server
{ "mcpServers": { … } }`;

/** One box for whatever a server's page says to paste, and below it what was understood, to change before it is added. */
export function CustomServer({ value, onChange, taken }: { value: CustomInput; onChange: (next: CustomInput) => void; taken: readonly string[] }) {
  const { text, problem, drafts } = value;
  const change = (draft: Draft) => onChange({ ...value, drafts: drafts.map((d) => (d.key === draft.key ? draft : d)) });
  const read = (pasted: string) => {
    const { servers, problem: wrong } = parseServers(pasted);
    onChange({ text: pasted, problem: wrong, drafts: servers.map(toDraft) });
  };

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <label className="block space-y-1.5">
          <span className="block text-xs font-medium text-muted-foreground">Address, start command or settings block</span>
          <Textarea
            value={text}
            onChange={(e) => read(e.target.value)}
            placeholder={EXAMPLE}
            rows={4}
            autoFocus
            spellCheck={false}
            className="min-h-24 font-mono text-xs"
          />
        </label>
        {problem ? (
          <p className="text-xs leading-relaxed text-status-waiting" role="status">
            {problem}
          </p>
        ) : text.trim() ? null : (
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs leading-relaxed text-muted-foreground">
              The line that adds it to an agent works too, and several at once.
            </p>
            {drafts.length === 0 ? (
              <Button size="sm" type="button" variant="ghost" className="-mr-2.5 text-muted-foreground" onClick={() => onChange({ ...NO_INPUT, drafts: [emptyDraft()] })}>
                Fill it in by hand
              </Button>
            ) : null}
          </div>
        )}
      </div>

      {drafts.length === 1 ? (
        <ServerFields
          key={drafts[0].key}
          value={drafts[0]}
          required={drafts[0].required}
          onChange={(next) => change({ ...drafts[0], ...next })}
          autoFocus={!text}
        />
      ) : drafts.length > 1 ? (
        <ul className="divide-y divide-border/40 overflow-hidden rounded-lg border border-border/60 bg-card/40">
          {drafts.map((draft) => (
            <DraftServerRow key={draft.key} draft={draft} problem={draftProblem(draft, drafts, taken)} onChange={change} />
          ))}
        </ul>
      ) : null}
    </div>
  );
}
