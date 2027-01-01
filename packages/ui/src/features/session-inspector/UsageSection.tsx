import { toast } from "sonner";
import { formatCompact } from "@/features/usage/format";
import { hasLimits, reportPercent } from "@/features/usage/headline";
import { LimitGauges } from "@/features/usage/LimitGauges";
import { refreshUsage, reportOnAccount, useLiveUsage } from "@/features/usage/liveUsage";
import { errorMessage } from "@/lib/errorMessage";
import { uiStore } from "@/store/ui";
import { useRefresh } from "./inspectorContext";
import { InspectorSection } from "./InspectorSection";
import { headerButton } from "./styles";

/** What is left of the plan this session runs on. `adapterId` is "" for a plain terminal. */
export function UsageSection({ adapterId, accountId }: { adapterId: string; accountId?: string }) {
  const { reports, accounts, updatedAt, syncing, syncingAdapterIds } = useLiveUsage();
  const ofAgent = reports.find((r) => r.adapterId === adapterId);
  const report = ofAgent && reportOnAccount(ofAgent, accounts, accountId);
  const reading = syncing || syncingAdapterIds.includes(adapterId);
  const refresh = () =>
    adapterId
      ? refreshUsage({ adapterId }).catch((e) => toast.error(errorMessage(e, "Couldn't read usage")))
      : undefined;
  useRefresh(refresh);

  const limits = report && hasLimits(report) ? report.limits : null;
  const tokens = report?.totals.totalTokens ?? 0;
  const percent = report && limits ? reportPercent(report) : undefined;
  const summary =
    percent !== undefined ? `${percent}%` : reading ? "Reading…" : tokens > 0 ? `${formatCompact(tokens)} tokens` : undefined;

  return (
    <InspectorSection
      id="usage"
      summary={summary}
      percent={percent}
      action={
        <button type="button" className={headerButton} onClick={() => uiStore.set({ usageModalOpen: true })}>
          Details
        </button>
      }
    >
      {limits ? (
        <LimitGauges
          inline
          limits={limits}
          fetchedAt={report?.fetchedAt ?? updatedAt}
          refreshing={reading}
          onRefresh={() => void refresh()}
        />
      ) : (
        <p className="text-xs text-muted-foreground">
          {reading
            ? "Reading usage limits…"
            : tokens > 0
              ? `${formatCompact(tokens)} tokens used in all sessions.`
              : "No plan limits to show."}
        </p>
      )}
    </InspectorSection>
  );
}
