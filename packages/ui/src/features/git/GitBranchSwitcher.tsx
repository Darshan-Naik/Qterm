import { useEffect, useMemo, useRef, useState } from "react";
import { Command } from "cmdk";
import { Check, ChevronLeft, Cloud, Loader2, Plus, Trash2 } from "lucide-react";
import { WithTooltip } from "@/components/ui/tooltip";
import { IconButton } from "@/components/ui/icon-button";
import { MatchText } from "@/components/ui/match-text";
import { SearchCommand } from "@/components/ui/search-command";
import { confirm } from "@/lib/confirm";
import { fuzzySearch, TEXT_KEYS } from "@/lib/fuzzy";
import { cn } from "@/lib/utils";
import { CheckoutTag } from "./CheckoutTag";
import { useBranchesElsewhere } from "./useBranchesElsewhere";
import { normalizeBranchName, sanitizeBranchInput, validBranchName } from "./branchName";

const ITEM_CLASS =
  "group/branch relative flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm aria-selected:bg-accent";
const HEADING_CLASS =
  "[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:text-meta [&_[cmdk-group-heading]]:text-muted-foreground";

export function GitBranchSwitcher({
  projectId,
  path,
  local,
  remote,
  current,
  dirty,
  busy,
  loading,
  error,
  onBack,
  onCheckout,
  onCheckoutRemote,
  onCreate,
  onDelete,
  onClearError,
}: {
  projectId: string;
  path: string;
  local: string[];
  /** Remote branches like origin/feature. */
  remote: string[];
  current: string;
  dirty: boolean;
  busy: string | null;
  loading?: boolean;
  error?: string;
  onBack: () => void;
  onCheckout: (name: string) => void;
  onCheckoutRemote: (name: string) => void;
  onCreate: (name: string) => void;
  onDelete: (name: string) => void;
  onClearError?: () => void;
}) {
  const [q, setQ] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const elsewhere = useBranchesElsewhere(projectId, path, current, true);
  const query = q.trim();
  const candidate = normalizeBranchName(query);
  const valid = validBranchName(candidate);
  const exact = useMemo(
    () => local.some((b) => b === query || b === candidate),
    [local, query, candidate]
  );
  // A remote branch that already has a local one is reached through it.
  const remoteOnly = useMemo(() => {
    const have = new Set(local);
    return remote.filter((r) => !have.has(r.slice(r.indexOf("/") + 1)));
  }, [local, remote]);

  const localHits = useMemo(() => fuzzySearch(query, local, { keys: TEXT_KEYS }), [query, local]);
  const remoteHits = useMemo(() => fuzzySearch(query, remoteOnly, { keys: TEXT_KEYS }), [query, remoteOnly]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const confirmSwitch = async () => {
    if (!dirty) return true;
    return confirm({
      title: "Switch branch?",
      description: "Uncommitted changes come along when git allows it.",
      confirmLabel: "Switch",
    });
  };

  const switchTo = async (name: string) => {
    if (name === current || !!busy || elsewhere.goThere(name)) return;
    if (await confirmSwitch()) onCheckout(name);
  };

  const switchToRemote = async (name: string) => {
    if (busy) return;
    if (await confirmSwitch()) onCheckoutRemote(name);
  };

  const create = async () => {
    if (!valid || exact) return;
    if (dirty) {
      const ok = await confirm({
        title: "Create branch?",
        description: "Uncommitted changes will come along to the new branch.",
        confirmLabel: "Create",
      });
      if (!ok) return;
    }
    onCreate(candidate);
  };

  const remove = async (name: string) => {
    if (name === current) return;
    const ok = await confirm({
      title: "Delete branch?",
      description: `${name} will be removed locally.`,
      confirmLabel: "Delete",
      destructive: true,
    });
    if (ok) onDelete(name);
  };

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-sidebar">
      <div className="flex items-center gap-1 border-b border-border/70 px-1.5 py-1.5">
        <IconButton size="md" label="Back (Esc)" onClick={onBack}>
          <ChevronLeft />
        </IconButton>
        <span className="text-sm font-medium">Switch branch</span>
      </div>
      <SearchCommand className="flex min-h-0 flex-1 flex-col" loop>
        <Command.Input
          ref={inputRef}
          data-tool-search=""
          value={q}
          onValueChange={(next) => {
            setQ(sanitizeBranchInput(next));
            onClearError?.();
          }}
          placeholder="Find or create a branch"
          className="h-9 w-full shrink-0 border-b border-border/70 bg-transparent px-3 text-sm outline-none placeholder:text-muted-foreground"
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              onBack();
            }
          }}
        />
        {error ? (
          <p className="border-b border-border/70 px-3 py-1.5 text-meta text-destructive">{error}</p>
        ) : null}
        <Command.List className="min-h-0 flex-1 overflow-auto p-1.5">
          <Command.Empty className="px-2 py-6 text-center text-xs text-muted-foreground">
            {loading
              ? "Loading…"
              : query && !valid
                ? "Invalid branch name"
                : "No matching branches"}
          </Command.Empty>
          {query && !exact && valid ? (
            <Command.Item
              value={`create ${candidate}`}
              onSelect={() => void create()}
              className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm aria-selected:bg-accent"
            >
              {busy === "create" ? (
                <Loader2 className="size-3.5 animate-spin opacity-70" />
              ) : (
                <Plus className="size-3.5 opacity-70" />
              )}
              Create “{candidate}”
            </Command.Item>
          ) : null}
          {query && !exact && !valid ? (
            <p className="px-2 py-1.5 text-xs text-muted-foreground">
              Invalid name: use letters, numbers, - and /
            </p>
          ) : null}
          {localHits.length > 0 ? (
            <Command.Group heading="Local" className={HEADING_CLASS}>
              {localHits.map(({ item: name, indexes }) => {
                const isCurrent = name === current;
                const deleting = busy === `delete:${name}`;
                return (
                  <Command.Item
                    key={name}
                    value={name}
                    onSelect={() => void switchTo(name)}
                    className={ITEM_CLASS}
                  >
                    <span className="flex size-3.5 shrink-0 items-center justify-center">
                      {busy === `checkout:${name}` || deleting ? (
                        <Loader2 className="size-3 animate-spin opacity-70" />
                      ) : isCurrent ? (
                        <Check className="size-3.5 opacity-80" />
                      ) : null}
                    </span>
                    <span className="min-w-0 flex-1 truncate">
                      <MatchText text={name} indexes={indexes[0]} />
                    </span>
                    <CheckoutTag place={elsewhere.placeOf(name)} />
                    {!isCurrent && !elsewhere.placeOf(name) ? (
                      <WithTooltip label="Delete branch">
                        <button
                          type="button"
                          aria-label={`Delete ${name}`}
                          disabled={!!busy}
                          className={cn(
                            "absolute right-1 flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground",
                            "opacity-0 hover:bg-hover hover:text-destructive group-hover/branch:opacity-100 group-aria-selected/branch:opacity-100 pointer-coarse:opacity-100",
                            "disabled:opacity-0"
                          )}
                          onPointerDown={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                          }}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            void remove(name);
                          }}
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </WithTooltip>
                    ) : null}
                  </Command.Item>
                );
              })}
            </Command.Group>
          ) : null}
          {remoteHits.length > 0 ? (
            <Command.Group heading="Remote" className={HEADING_CLASS}>
              {remoteHits.map(({ item: name, indexes }) => (
                <Command.Item
                  key={`remote:${name}`}
                  value={`remote ${name}`}
                  onSelect={() => void switchToRemote(name)}
                  className={ITEM_CLASS}
                >
                  <span className="flex size-3.5 shrink-0 items-center justify-center">
                    {busy === `checkout:${name}` ? (
                      <Loader2 className="size-3 animate-spin opacity-70" />
                    ) : (
                      <Cloud className="size-3 opacity-50" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-muted-foreground group-aria-selected/branch:text-foreground">
                    <MatchText text={name} indexes={indexes[0]} />
                  </span>
                </Command.Item>
              ))}
            </Command.Group>
          ) : null}
        </Command.List>
      </SearchCommand>
    </div>
  );
}
