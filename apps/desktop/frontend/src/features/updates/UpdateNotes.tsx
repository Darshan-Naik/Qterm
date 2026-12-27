import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { MarkdownView } from "@/components/markdown/MarkdownView";
import { FetchAppReleaseNotes } from "../../../wailsjs/go/main/App";

/** "What's new" for a version, read from GitHub when it is opened. */
export function UpdateNotes({ version }: { version: string }) {
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState<string | null>(null);
  useEffect(() => setNotes(null), [version]);
  useEffect(() => {
    if (!open || notes !== null) return;
    let stale = false;
    void FetchAppReleaseNotes(version)
      .catch(() => "")
      .then((text) => {
        if (!stale) setNotes(text);
      });
    return () => {
      stale = true;
    };
  }, [open, notes, version]);

  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <div className="mt-3 border-t border-border/40 pt-2.5">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((on) => !on)}
        className="inline-flex items-center gap-1 text-[11.5px] font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <Chevron className="size-3.5" />
        What's new in {version}
      </button>
      {open ? (
        <div className="mt-2 max-h-56 overflow-y-auto rounded-md border border-border/50 bg-muted/30 p-3 text-[11.5px] leading-relaxed text-foreground/90">
          {notes === null ? "Loading…" : notes ? <MarkdownView source={notes} /> : "No notes for this version."}
        </div>
      ) : null}
    </div>
  );
}
