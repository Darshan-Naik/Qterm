import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePRDraft } from "./drafts";
import { TEXTAREA_CLASS } from "./PRComment";

export type PRLineAnchor = { line: number; side: "left" | "right" };

/** The box for a new review comment on a diff line. What is typed is kept until it is posted or cancelled. */
export function PRLineComment({
  path,
  number,
  file,
  anchor,
  onSubmit,
  onClose,
}: {
  path: string;
  number: number;
  file: string;
  anchor: PRLineAnchor;
  /** Resolves true once GitHub has it. */
  onSubmit: (body: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const [body, setBody] = usePRDraft(path, number, `line:${file}:${anchor.side}:${anchor.line}`);
  const [busy, setBusy] = useState(false);
  const close = () => {
    setBody("");
    onClose();
  };
  const submit = () => {
    if (!body.trim() || busy) return;
    setBusy(true);
    void onSubmit(body.trim())
      .then((ok) => ok && close())
      .finally(() => setBusy(false));
  };
  return (
    <div className="flex max-w-3xl flex-col gap-1.5 px-3 py-2 font-sans">
      <div className="text-meta text-muted-foreground">
        Line {anchor.line}
        {anchor.side === "left" ? " (before)" : ""}
      </div>
      <textarea
        autoFocus
        value={body}
        rows={3}
        placeholder="Comment on this line"
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit();
          if (e.key === "Escape") {
            e.stopPropagation();
            close();
          }
        }}
        className={TEXTAREA_CLASS}
      />
      <div className="flex justify-end gap-1.5">
        <Button size="sm" variant="ghost" onClick={close}>
          Cancel
        </Button>
        <Button size="sm" disabled={busy || !body.trim()} onClick={submit}>
          {busy ? <Loader2 className="animate-spin" /> : null}
          Comment
        </Button>
      </div>
    </div>
  );
}
