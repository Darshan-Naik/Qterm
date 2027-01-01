import { useLayoutEffect, useRef } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Textarea } from "@/components/ui/textarea";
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
  const ready = canCommit && !busy && !generating && !!message.trim();
  // Told what is missing where it can be read; ⌘↵ only once it would do something.
  const placeholder = generating ? "Writing message…" : canCommit ? "Commit message (⌘↵ to commit)" : "Stage files to commit";

  // As tall as what is written, up to five lines.
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = fieldRef.current;
    if (!el) return;
    el.style.height = "auto";
    if (message) el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
  }, [message]);

  return (
    <div
      className="relative z-20 shrink-0 border-t border-sidebar-border/80 bg-sidebar px-2.5 pb-2.5 pt-2"
      data-vt-cover="git-commit"
    >
      <div className="relative">
        <Textarea
          ref={fieldRef}
          value={message}
          onChange={(e) => setCommitDraft(path, e.target.value)}
          placeholder={placeholder}
          rows={2}
          disabled={generating}
          aria-label="Commit message"
          className="max-h-[calc(5lh+--spacing(3)+2px)] min-h-0 resize-none py-1.5 pr-9 text-xs"
          onKeyDown={(e) => {
            if (!(e.metaKey || e.ctrlKey) || e.key !== "Enter") return;
            e.preventDefault();
            e.stopPropagation();
            if (!ready) return;
            if (e.shiftKey) onCommitPush(message);
            else onCommit(message);
          }}
        />
        <IconButton
          label={canCommit ? "Write message with the agent" : "Stage files to have a message written"}
          className="absolute right-1 top-1"
          disabled={!!busy || !canCommit || generating}
          onClick={() => void generateCommitMessage(path)}
        >
          {generating ? <Loader2 className="animate-spin" /> : <Sparkles />}
        </IconButton>
      </div>
      <div className="mt-1.5 flex items-center gap-1.5">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          title="Commit and push (⇧⌘↵)"
          disabled={!ready}
          onClick={() => onCommitPush(message)}
        >
          {busy === "commit-push" ? <Loader2 className="animate-spin" /> : null}
          Commit & push
        </Button>
        <Button
          type="button"
          size="sm"
          // Filled once it can be pressed.
          variant={ready || busy === "commit" ? "default" : "secondary"}
          className="min-w-0 flex-1"
          disabled={!ready}
          onClick={() => onCommit(message)}
        >
          {busy === "commit" ? <Loader2 className="animate-spin" /> : null}
          Commit
        </Button>
      </div>
    </div>
  );
}
