import { cn } from "@/lib/utils";

type BrowserProgressBarProps = {
  loading: boolean;
  progress: number;
};

/** A hairline under the toolbar while a page loads. */
export function BrowserProgressBar({ loading, progress }: BrowserProgressBarProps) {
  return (
    <div className="relative h-px shrink-0 bg-border/40">
      <div
        className={cn(
          "absolute inset-y-0 left-0 bg-primary transition-[width,opacity] duration-200 ease-out",
          loading ? "opacity-100" : "opacity-0"
        )}
        style={{ width: `${Math.max(8, Math.min(100, (loading ? progress : 1) * 100))}%` }}
      />
    </div>
  );
}
