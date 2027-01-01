import { useEffect, useMemo, useState } from "react";
import { Check, Cloud, GitBranch, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import {
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { DropdownMenuSearch } from "@/components/ui/menu-search";
import { MatchText } from "@/components/ui/match-text";
import { confirm } from "@/lib/confirm";
import { fuzzySearch, TEXT_KEYS } from "@/lib/fuzzy";
import { invalidateGit, useGitBranchSet } from "@/queries";
import {
  GitCheckout,
  GitCheckoutRemoteBranch,
  GitCreateBranch,
} from "../../../wailsjs/go/main/App";
import { normalizeBranchName, sanitizeBranchInput, validBranchName } from "./branchName";
import { CheckoutTag } from "./CheckoutTag";
import { useBranchesElsewhere } from "./useBranchesElsewhere";

const NO_BRANCHES: string[] = [];

function stripRemotePrefix(full: string) {
  const slash = full.indexOf("/");
  return slash >= 0 ? full.slice(slash + 1) : full;
}

/**
 * Search / create / checkout branch list shared by the title-bar BranchBadge
 * and the Git panel header dropdown. Expects to be rendered inside a
 * flex-col DropdownMenuContent so the search input stays pinned at the top
 * while only the branch list scrolls.
 */
export function BranchPickerMenu({
  projectId,
  path,
  open,
  onClose,
  onAfterCheckout,
}: {
  projectId: string;
  path: string;
  open: boolean;
  onClose: () => void;
  onAfterCheckout: () => void;
}) {
  const branchQuery = useGitBranchSet(path, open);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  const branches = branchQuery.data;
  const local = branches?.local ?? NO_BRANCHES;
  const remote = branches?.remote ?? NO_BRANCHES;
  const current = branches?.current ?? "";

  const elsewhere = useBranchesElsewhere(projectId, path, current, open);

  const trimmed = query.trim();
  const candidate = normalizeBranchName(trimmed);
  const validCandidate = validBranchName(candidate);

  const localHits = useMemo(() => fuzzySearch(trimmed, local, { keys: TEXT_KEYS }), [local, trimmed]);
  const remoteHits = useMemo(
    () => fuzzySearch(trimmed, remote, { keys: TEXT_KEYS }),
    [remote, trimmed]
  );

  const localMatch = useMemo(
    () => local.find((b) => b === trimmed || b === candidate),
    [local, trimmed, candidate]
  );
  const remoteMatch = useMemo(
    () =>
      !localMatch
        ? remote.find((b) => b === trimmed || stripRemotePrefix(b) === trimmed || stripRemotePrefix(b) === candidate)
        : undefined,
    [localMatch, remote, trimmed, candidate]
  );

  const checkoutLocal = async (branch: string) => {
    if (busy || branch === current) return;
    if (elsewhere.goThere(branch)) {
      onClose();
      return;
    }
    setBusy(true);
    onClose();
    try {
      const r = await GitCheckout(path, branch);
      if (r?.ok) {
        invalidateGit(path);
        toast.success(`Checked out ${branch}`);
        onAfterCheckout();
      } else {
        toast.error(r?.stderr || `Couldn’t switch to ${branch}`);
      }
    } catch (err) {
      toast.error(String((err as { message?: string })?.message || err || "Checkout failed"));
    } finally {
      setBusy(false);
    }
  };

  const checkoutRemote = async (remoteBranch: string) => {
    if (busy) return;
    setBusy(true);
    onClose();
    try {
      const r = await GitCheckoutRemoteBranch(path, remoteBranch);
      if (r?.ok) {
        invalidateGit(path);
        toast.success(`Checked out ${stripRemotePrefix(remoteBranch)}`);
        onAfterCheckout();
      } else {
        toast.error(r?.stderr || `Couldn’t check out ${remoteBranch}`);
      }
    } catch (err) {
      toast.error(String((err as { message?: string })?.message || err || "Checkout failed"));
    } finally {
      setBusy(false);
    }
  };

  const createBranch = async (name: string) => {
    if (!validBranchName(name) || busy) return;
    setBusy(true);
    onClose();
    try {
      const r = await GitCreateBranch(path, name);
      if (r?.ok) {
        invalidateGit(path);
        toast.success(`Created branch ${name}`);
        onAfterCheckout();
      } else {
        toast.error(r?.stderr || `Couldn’t create ${name}`);
      }
    } catch (err) {
      toast.error(String((err as { message?: string })?.message || err || "Branch creation failed"));
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    if (!trimmed || busy) return;
    if (localMatch) {
      await checkoutLocal(localMatch);
      return;
    }
    if (remoteMatch) {
      await checkoutRemote(remoteMatch);
      return;
    }
    if (!validCandidate) {
      toast.error("Invalid branch name");
      return;
    }
    const ok = await confirm({
      title: `Create branch “${candidate}”?`,
      description: "No existing branch matches this name. A new branch will be created from HEAD.",
      confirmLabel: "Create branch",
    });
    if (ok) await createBranch(candidate);
  };

  const loading = !branches && branchQuery.isFetching;

  return (
    <>
      <DropdownMenuSearch
        value={query}
        onChange={(next) => setQuery(sanitizeBranchInput(next))}
        placeholder="Search or create branch"
        onKeyDown={(e) => {
          if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
          e.preventDefault();
          void submit();
        }}
      />

      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
        {loading ? (
          <div className="flex items-center gap-1.5 px-2 py-2 text-meta text-muted-foreground">
            <Loader2 className="size-3 animate-spin" />
            Loading branches…
          </div>
        ) : null}

        {localHits.length > 0 ? (
          <>
            <DropdownMenuLabel>Local</DropdownMenuLabel>
            {localHits.map(({ item: name, indexes }) => {
              const isCurrent = name === current;
              return (
                <DropdownMenuItem key={`l-${name}`} disabled={busy} onSelect={() => void checkoutLocal(name)}>
                  <GitBranch className="size-3.5" />
                  <span className="min-w-0 flex-1 truncate">
                    <MatchText text={name} indexes={indexes[0]} />
                  </span>
                  <CheckoutTag place={elsewhere.placeOf(name)} />
                  {isCurrent ? <Check className="size-3.5 text-primary" aria-label="Current" /> : null}
                </DropdownMenuItem>
              );
            })}
          </>
        ) : null}

        {remoteHits.length > 0 ? (
          <>
            {localHits.length > 0 ? <DropdownMenuSeparator className="mx-0" /> : null}
            <DropdownMenuLabel>Remote</DropdownMenuLabel>
            {remoteHits.map(({ item: name, indexes }) => (
              <DropdownMenuItem key={`r-${name}`} disabled={busy} onSelect={() => void checkoutRemote(name)}>
                <Cloud className="size-3.5 shrink-0 opacity-50" />
                <span className="min-w-0 flex-1 truncate text-muted-foreground">
                  <MatchText text={name} indexes={indexes[0]} />
                </span>
              </DropdownMenuItem>
            ))}
          </>
        ) : null}

        {branches && trimmed && localHits.length === 0 && remoteHits.length === 0 ? (
          validCandidate ? (
            <DropdownMenuItem disabled={busy} onSelect={() => void createBranch(candidate)}>
              <Plus className="size-3.5 shrink-0 opacity-70" />
              <span className="min-w-0 flex-1 truncate">
                Create <span className="font-medium text-foreground">{candidate}</span>
              </span>
            </DropdownMenuItem>
          ) : (
            <div className="px-2 py-1.5 text-meta text-muted-foreground">Invalid branch name</div>
          )
        ) : null}

        {branches && !trimmed && local.length === 0 && remote.length === 0 ? (
          <div className="px-2 py-1.5 text-meta text-muted-foreground">No branches yet</div>
        ) : null}
      </div>
    </>
  );
}
