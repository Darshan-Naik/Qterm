type Props = {
  onOpenUsage: () => void;
  summary?: string;
};

export function UsageSection({ onOpenUsage, summary }: Props) {
  return (
    <div className="space-y-2">
      <p className="text-[12px] text-muted-foreground">
        {summary || "Open usage to see plan limits for connected agents."}
      </p>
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
