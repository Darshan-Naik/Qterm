import type { ChatItem } from "./types";

export function ChatNextStepCard({ item }: { item: ChatItem }) {
  return (
    <div className="rounded-lg border border-border/40 bg-muted/5 px-3 py-2 text-[12.5px]">
      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{item.name || "Next"}</p>
      <p className="mt-1 text-foreground/90">{item.text || item.summary}</p>
    </div>
  );
}
