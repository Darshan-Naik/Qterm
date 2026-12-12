import { Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { generateCommitMessage, setCommitDraft, useCommitDraft } from "./commitDraft";

export function GitCommitBox({
  path,
  canCommit,
  busy,
  onCommit,
  onCommitPush,
}: {
  path: string;
  canCommit: boolean;
  busy: string | null;
  onCommit: (message: string) => void;
  onCommitPush: (message: string) => void;
}) {
  const message = useCommitDraft((s) => s.drafts[path] ?? "");
  const generating = useCommitDraft((s) => !!s.generating[path]);
  const empty = !message.trim();
  const blocked = empty || !!busy || !canCommit || generating;

  return (
    <div className="relative z-20 shrink-0 border-t border-sidebar-border/80 bg-sidebar px-2.5 pb-2.5 pt-2">
      <div className="relative">
        <textarea
          value={message}
          onChange={(e) => setCommitDraft(path, e.target.value)}
          placeholder={generating ? "Writing message…" : canCommit ? "Commit message" : "Stage files to commit"}
          rows={2}
          disabled={!!busy || generating}
          aria-label="Commit message"
          className="w-full resize-none rounded-md bg-secondary/70 px-2.5 py-1.5 pr-9 text-[12px] outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring/30 disabled:opacity-70"
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
              e.preventDefault();
              e.stopPropagation();
              if (blocked) return;
              if (e.shiftKey) onCommitPush(message);
              else onCommit(message);
            }
          }}
        />
        <WithTooltip label={generating ? "Writing message…" : "Write message with the agent"}>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="absolute right-1 top-1 size-7 text-muted-foreground"
            disabled={!!busy || !canCommit || generating}
            aria-label="Write message with the agent"
            onClick={() => void generateCommitMessage(path)}
          >
            {generating ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}
          </Button>
        </WithTooltip>
      </div>
      <div className="mt-1.5 flex items-center gap-1.5">
        <Button
          type="button"
          size="sm"
          className="h-7 min-w-0 flex-1 text-[12px]"
          disabled={blocked}
          onClick={() => onCommit(message)}
        >
          {busy === "commit" ? <Loader2 className="size-3.5 animate-spin" /> : null}
          Commit
          <span className="text-[10px] font-normal tracking-wide text-primary-foreground/70">⌘↵</span>
        </Button>
        <WithTooltip label="Commit and push (⇧⌘↵)">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 shrink-0 px-2.5 text-[12px]"
            disabled={blocked}
            onClick={() => onCommitPush(message)}
          >
            {busy === "commit-push" ? <Loader2 className="size-3.5 animate-spin" /> : null}
            Commit & push
          </Button>
        </WithTooltip>
      </div>
    </div>
  );
}
