import { ArrowDownToLine, ArrowUpToLine, Check, GitMerge } from "lucide-react";
import { Button } from "@/components/ui/button";
import { confirm } from "@/lib/confirm";
import type { GitFile } from "./types";

const OPERATION_LABEL: Record<string, string> = {
  merge: "Merge",
  rebase: "Rebase",
  "cherry-pick": "Cherry-pick",
  revert: "Revert",
};

export function ConflictsSection({
  conflicted,
  operation,
  busy,
  onOpenFile,
  onAccept,
  onMarkResolved,
  onContinue,
  onAbort,
}: {
  conflicted: GitFile[];
  operation: string;
  busy: string | null;
  onOpenFile: (file: GitFile) => void;
  onAccept: (files: GitFile[], side: "ours" | "theirs") => void;
  onMarkResolved: (files: GitFile[]) => void;
  onContinue: () => void;
  onAbort: () => void;
}) {
  if (!operation && conflicted.length === 0) return null;
  const label = operation ? OPERATION_LABEL[operation] || operation : null;

  const confirmAbort = async () => {
    const ok = await confirm({
      title: `Abort ${label?.toLowerCase() || "operation"}?`,
      description: "In-progress conflict resolution will be discarded.",
      confirmLabel: "Abort",
      destructive: true,
    });
    if (ok) onAbort();
  };

  const confirmAccept = async (file: GitFile, side: "ours" | "theirs") => {
    const sideLabel = side === "ours" ? "current" : "incoming";
    const ok = await confirm({
      title: `Use ${sideLabel} for ${file.path.split("/").pop() || file.path}?`,
      description: `The ${sideLabel} version replaces the file and it is marked resolved.`,
      confirmLabel: `Use ${sideLabel}`,
      destructive: true,
    });
    if (ok) onAccept([file], side);
  };

  const confirmBulkAccept = async (side: "ours" | "theirs") => {
    const sideLabel = side === "ours" ? "current" : "incoming";
    const ok = await confirm({
      title: `Accept ${sideLabel} for all ${conflicted.length} files?`,
      description: `Every conflicted file will use the ${sideLabel} version and be marked resolved.`,
      confirmLabel: `Use ${sideLabel}`,
      destructive: true,
    });
    if (ok) onAccept(conflicted, side);
  };

  return (
    <div className="mx-2.5 mb-2 mt-2 space-y-2">
      {label ? (
        <div className="rounded-md border border-amber-500/25 bg-amber-500/10 px-2.5 py-2 text-[11px]">
          <div className="flex items-center gap-1.5 font-medium text-amber-600 dark:text-amber-400">
            <GitMerge className="size-3.5 shrink-0" />
            {label} in progress
          </div>
          <p className="mt-0.5 text-muted-foreground">
            {conflicted.length > 0
              ? `Resolve ${conflicted.length} conflict${conflicted.length === 1 ? "" : "s"}, then continue.`
              : "All conflicts resolved. Continue when ready."}
          </p>
          <div className="mt-2 flex gap-1.5">
            <Button
              size="sm"
              className="h-6 flex-1 px-2 text-[11px]"
              disabled={!!busy || conflicted.length > 0}
              onClick={onContinue}
            >
              Continue {label.toLowerCase()}
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-6 px-2 text-[11px]"
              disabled={!!busy}
              onClick={() => void confirmAbort()}
            >
              Abort
            </Button>
          </div>
        </div>
      ) : null}

      {conflicted.length > 0 ? (
        <div className="rounded-md border border-border/60">
          <div className="space-y-1 border-b border-border/60 px-2 py-1.5">
            <div className="text-[11px] font-medium text-muted-foreground">
              Conflicts ({conflicted.length})
            </div>
            <div className="flex flex-wrap items-center gap-1">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-6 gap-1 px-1.5 text-[10px]"
                disabled={!!busy}
                onClick={() => void confirmBulkAccept("ours")}
              >
                <ArrowUpToLine className="size-3" />
                Current
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-6 gap-1 px-1.5 text-[10px]"
                disabled={!!busy}
                onClick={() => void confirmBulkAccept("theirs")}
              >
                <ArrowDownToLine className="size-3" />
                Incoming
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-6 gap-1 px-1.5 text-[10px]"
                disabled={!!busy}
                onClick={() => onMarkResolved(conflicted)}
              >
                <Check className="size-3" />
                Mark
              </Button>
            </div>
          </div>
          <ul className="max-h-40 overflow-auto py-1">
            {conflicted.map((f) => (
              <li key={f.path} className="flex items-center gap-1 px-2 py-0.5">
                <button
                  type="button"
                  title={f.path}
                  className="min-w-0 flex-1 truncate text-left text-[12px] hover:underline"
                  onClick={() => onOpenFile(f)}
                >
                  {f.path.split("/").pop() || f.path}
                </button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-6 shrink-0 px-1.5 text-[10px]"
                  disabled={!!busy}
                  onClick={() => void confirmAccept(f, "ours")}
                >
                  Ours
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-6 shrink-0 px-1.5 text-[10px]"
                  disabled={!!busy}
                  onClick={() => void confirmAccept(f, "theirs")}
                >
                  Theirs
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-6 shrink-0"
                  aria-label="Mark resolved"
                  title="Mark resolved"
                  disabled={!!busy}
                  onClick={() => onMarkResolved([f])}
                >
                  <Check className="size-3" />
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
