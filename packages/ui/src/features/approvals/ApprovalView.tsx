import { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { ChevronDown, ShieldQuestion, TriangleAlert } from "lucide-react";
import { OwnToolBadge } from "@/features/chat/OwnToolBadge";
import type { ChatApproval } from "@/features/chat/types";
import { chipClass } from "@/features/prompt/ChipFace";
import { cn } from "@/lib/utils";
import { ApprovalDetails } from "./ApprovalDetails";
import { ApprovalPathText } from "./ApprovalPathText";
import { ApprovalText } from "./ApprovalText";
import { ApprovalValue } from "./ApprovalValue";
import { describeApproval } from "./describeApproval";
import { hasHidden, lookalikes, oddSplitter } from "./oddText";

export type ApprovalViewHandle = {
  /** Brings more of the request into view. False once all of it has been. */
  revealMore: () => boolean;
};

type ApprovalViewProps = {
  approval: ChatApproval;
  /** The answers, on a row of their own below. */
  actions: ReactNode;
  /** Where something already says a permission is asked for: no shield. */
  compact?: boolean;
  boxClassName?: string;
  handleRef?: Ref<ApprovalViewHandle>;
};

/**
 * A request for permission, the same wherever it waits: the chat, the notch and
 * a bot's popover. Closed it is one row (what it is about, and a word for what
 * is left out); open, the whole of it in a box that scrolls.
 */
export function ApprovalView({
  approval,
  actions,
  compact = false,
  boxClassName = "max-h-[40vh]",
  handleRef,
}: ApprovalViewProps) {
  const [open, setOpen] = useState(false);
  const [cut, setCut] = useState(false);
  const [below, setBelow] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const shownId = useRef(approval.id);
  useEffect(() => {
    if (shownId.current === approval.id) return;
    shownId.current = approval.id;
    setOpen(false);
  }, [approval.id]);

  const request = useMemo(() => describeApproval(approval), [approval]);
  const split = useMemo(() => oddSplitter(approval.odd), [approval.odd]);
  const alike = useMemo(() => lookalikes(approval.odd), [approval.odd]);
  const { value } = request;
  const more = request.hasMore || cut;
  const expandable = request.expandable || cut;
  const indent = compact ? "" : "pl-[1.375rem]";

  const measure = () => {
    const el = boxRef.current;
    setBelow(!!el && el.scrollTop + el.clientHeight < el.scrollHeight - 1);
  };
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!open || !el) {
      setBelow(false);
      return;
    }
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(el);
    return () => watcher.disconnect();
  }, [open, request]);

  useImperativeHandle(handleRef, () => ({
    revealMore: () => {
      if (!open && more) {
        setOpen(true);
        return true;
      }
      const el = boxRef.current;
      if (!el || el.scrollTop + el.clientHeight >= el.scrollHeight - 1) return false;
      el.scrollBy({ top: Math.max(48, el.clientHeight - 24) });
      return true;
    },
  }));

  // Open, the value's line goes and the file it is about joins the heading.
  const head = request.command === undefined ? request.label : request.whose;
  const path = request.command === undefined ? request.paths[0] : undefined;
  const showPath = path && (open || request.files.length > 0 || value?.text !== path.shown);
  const added = request.files.reduce((n, f) => n + f.added, 0);
  const removed = request.files.reduce((n, f) => n + f.removed, 0);
  const showValue = value && !open && !(showPath && request.files.length > 0);

  return (
    <div className="flex min-w-0 flex-col">
      <div className="flex min-h-6 min-w-0 items-center gap-2">
        {compact ? null : <ShieldQuestion className="size-3.5 shrink-0 text-status-waiting" />}
        {head ? (
          <span className={cn("min-w-0 truncate text-sm font-medium", showValue ? "max-w-[60%] shrink-0" : "shrink")}>
            {request.server?.own ? (
              <span className="mr-1.5 inline-flex align-middle">
                <OwnToolBadge />
              </span>
            ) : request.server ? (
              <span className={chipClass("mcp", "mr-1.5")}>
                <span className="truncate">
                  <ApprovalText text={request.server.name} split={split} />
                </span>
              </span>
            ) : null}
            <ApprovalText text={head} split={split} />
            {showPath ? (
              <span className="ml-1.5 font-mono text-xs font-normal">
                <ApprovalPathText path={path} split={split} />
                {request.paths.length > 1 ? ` +${request.paths.length - 1}` : null}
              </span>
            ) : null}
          </span>
        ) : null}
        {request.files.length > 0 ? (
          <span className="shrink-0 text-meta tabular-nums">
            <span className="text-git-added">+{added}</span> <span className="text-git-deleted">-{removed}</span>
          </span>
        ) : null}
        {showValue ? (
          <ApprovalValue
            text={value.text}
            full={value.full}
            split={split}
            onCut={setCut}
            onOpen={expandable ? () => setOpen(true) : undefined}
          />
        ) : (
          <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
            {request.empty ? "The agent didn’t say what this will do" : null}
          </span>
        )}
        {expandable || open ? (
          <button
            type="button"
            aria-expanded={open}
            aria-label={open ? "Hide the details" : "Show the whole request"}
            onClick={() => setOpen(!open)}
            className="flex h-6 shrink-0 items-center gap-1 rounded-md px-1 text-meta text-muted-foreground transition-colors hover:text-foreground focus-ring data-[lit]:text-foreground"
          >
            {open ? null : (request.hint || (cut ? "more" : null))}
            <ChevronDown className={cn("size-3 transition-transform", open && "rotate-180")} />
          </button>
        ) : null}
      </div>
      {hasHidden(approval.odd) ? (
        <p className={cn("mt-1 flex items-center gap-1 text-meta font-medium text-status-waiting", indent)}>
          <TriangleAlert className="size-3 shrink-0" />
          Hidden characters
        </p>
      ) : null}
      {alike.length > 0 ? (
        <p className={cn("mt-1 flex min-w-0 items-center gap-1 text-meta text-muted-foreground", indent)}>
          <TriangleAlert className="size-3 shrink-0 text-status-waiting" />
          <span className="truncate">
            Look-alike characters: <span className="font-mono">{alike.slice(0, 4).join("  ")}</span>
          </span>
        </p>
      ) : null}
      {open ? (
        <div className="mt-1.5">
          <ApprovalDetails
            request={request}
            changes={approval.changes ?? []}
            split={split}
            boxRef={boxRef}
            onScroll={measure}
            className={boxClassName}
          />
        </div>
      ) : null}
      {below ? (
        <p className={cn("mt-1 flex items-center gap-1 text-meta text-muted-foreground", indent)}>
          <ChevronDown className="size-3" />
          More below
        </p>
      ) : null}
      <div className="mt-2 flex">{actions}</div>
    </div>
  );
}
