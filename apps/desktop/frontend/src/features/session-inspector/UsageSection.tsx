import { UsageWindowRow } from "@/features/usage/UsageWindowRow";
import { formatCompact } from "@/features/usage/format";
import { headlineWindow } from "@/features/usage/headline";
import { useLiveUsage } from "@/features/usage/liveUsage";

type Props = {
  /** The session's agent, "" for a plain terminal. */
  adapterId: string;
  onOpenUsage: () => void;
};

/** What is left of the plan this session runs on. */
export function UsageSection({ adapterId, onOpenUsage }: Props) {
  const { reports } = useLiveUsage();
  const report = reports.find((r) => r.adapterId === adapterId);
  const window = headlineWindow(report?.limits?.windows);
  const tokens = report?.totals.totalTokens ?? 0;
  return (
    <div className="space-y-2">
      {window ? (
        <UsageWindowRow window={window} />
      ) : (
        <p className="text-[12px] text-muted-foreground">
          {tokens > 0 ? `${formatCompact(tokens)} tokens used in all sessions.` : "No plan limits to show."}
        </p>
      )}
      <button
        type="button"
        className="text-[12px] text-sidebar-foreground underline-offset-2 hover:underline"
        onClick={onOpenUsage}
      >
        Open usage
      </button>
    </div>
  );
}
