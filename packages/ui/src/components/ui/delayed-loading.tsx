import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

const DELAY_MS = 250;

/** Fills a view while it loads, and says so only once that takes a while: most answers are there before a spinner is. */
export function DelayedLoading({ label, className }: { label: string; className?: string }) {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setLate(true), DELAY_MS);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <div
      role="status"
      className={cn("flex h-full min-h-24 w-full items-center justify-center gap-2 text-xs text-muted-foreground", className)}
    >
      {late ? (
        <>
          <Loader2 className="size-3.5 animate-spin" />
          {label}
        </>
      ) : null}
    </div>
  );
}
