import { Archive, ArrowDownToLine, ChevronRight, CornerUpLeft, Loader2, Trash2 } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { Reveal } from "@/components/ui/reveal";
import { confirm } from "@/lib/confirm";
import { CHEVRON_TURN } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { RowActions } from "./RowActions";
import { stashesOpen } from "./stashesOpen";
import type { GitStash } from "./types";

/** What is stashed, at the foot of the git panel. Not there when nothing is. */
export function StashesSection({
  stashes,
  busy,
  onApply,
  onPop,
  onDrop,
}: {
  stashes: readonly GitStash[];
  busy: string | null;
  onApply: (ref: string) => void;
  onPop: (ref: string) => void;
  onDrop: (ref: string) => void;
}) {
  const open = stashesOpen.useValue();
  if (stashes.length === 0) return null;

  const drop = async (stash: GitStash) => {
    const ok = await confirm({
      title: "Drop this stash?",
      description: `“${stash.message || stash.ref}” is deleted for good.`,
      confirmLabel: "Drop stash",
      destructive: true,
    });
    if (ok) onDrop(stash.ref);
  };

  return (
    <div className="shrink-0 border-t border-sidebar-border/80 bg-sidebar" data-vt-cover="git-stashes">
      <button
        type="button"
        aria-expanded={open}
        onClick={stashesOpen.toggle}
        className="flex w-full items-center gap-0.5 px-2 py-1.5 text-meta text-muted-foreground transition-colors hover:text-foreground focus-ring-inset"
      >
        <ChevronRight className={cn("size-3", CHEVRON_TURN, open && "rotate-90")} />
        Stashes <span className="tabular-nums">{stashes.length}</span>
      </button>
      <Reveal open={open}>
        <ul className="max-h-36 overflow-y-auto pb-1.5">
          {stashes.map((stash) => (
            <li key={stash.ref} className="group/row relative flex min-w-0 items-center gap-2 px-3 py-1 hover:bg-hover">
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs" title={stash.message}>
                  {stash.message || stash.ref}
                </p>
                <p className="truncate text-micro text-muted-foreground">
                  <span className="font-mono">{stash.ref}</span>
                  {stash.age ? ` · ${stash.age}` : ""}
                </p>
              </div>
              <RowActions>
                <IconButton label="Apply stash" disabled={!!busy} onClick={() => onApply(stash.ref)}>
                  <ArrowDownToLine />
                </IconButton>
                <IconButton label="Pop stash" disabled={!!busy} onClick={() => onPop(stash.ref)}>
                  <CornerUpLeft />
                </IconButton>
                <IconButton label="Drop stash" tone="danger" disabled={!!busy} onClick={() => void drop(stash)}>
                  <Trash2 />
                </IconButton>
              </RowActions>
              {busy?.startsWith("stash-") && busy.endsWith(`:${stash.ref}`) ? (
                <Loader2 size={14} className="w-4 shrink-0 animate-spin text-muted-foreground" />
              ) : (
                <Archive size={12} className="w-4 shrink-0 text-muted-foreground/70" />
              )}
            </li>
          ))}
        </ul>
      </Reveal>
    </div>
  );
}
