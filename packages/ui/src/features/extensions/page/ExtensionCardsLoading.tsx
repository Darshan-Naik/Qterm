import { cn } from "@/lib/utils";

const CARDS = 6;
const PULSE = "motion-safe:animate-pulse";

/** The catalog's first read, with nothing kept from before: the shape of the cards, so they don't jump in. */
export function ExtensionCardsLoading({ className }: { className?: string }) {
  return (
    <div className={className} aria-hidden>
      {Array.from({ length: CARDS }, (_, i) => (
        <div key={i} className="overflow-hidden rounded-lg border border-border/60 bg-card/40">
          <div className={cn("aspect-[16/10] bg-muted/40", PULSE)} />
          <div className="space-y-2 p-3">
            <div className={cn("h-3 w-2/3 rounded-md bg-muted/60", PULSE)} />
            <div className={cn("h-2.5 w-full rounded-md bg-muted/40", PULSE)} />
          </div>
        </div>
      ))}
    </div>
  );
}
