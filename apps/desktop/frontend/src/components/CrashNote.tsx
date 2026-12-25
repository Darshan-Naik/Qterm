import { Button } from "@/components/ui/button";

type CrashNoteProps = {
  title: string;
  error: Error;
  onRetry: () => void;
  /** Offered where trying the part again may not be enough. */
  onReload?: () => void;
};

/** Stands in for a part of the app that failed to draw. */
export function CrashNote({ title, error, onRetry, onReload }: CrashNoteProps) {
  return (
    <div role="alert" className="flex size-full min-h-0 flex-col items-center justify-center gap-3 bg-background p-6 text-center">
      <p className="text-[13.5px] font-medium text-foreground">{title}</p>
      <p className="line-clamp-4 max-w-md select-text break-words font-mono text-[11.5px] text-muted-foreground">
        {error.message || error.name}
      </p>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Button>
        {onReload ? (
          <Button size="sm" onClick={onReload}>
            Reload window
          </Button>
        ) : null}
      </div>
    </div>
  );
}
